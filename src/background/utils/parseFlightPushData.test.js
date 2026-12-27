import parseFlightPushData, { extractFlightCallsFromScripts } from './parseFlightPushData';

describe('parseFlightPushData', () => {
  it('returns undefined for non-string input', () => {
    expect(parseFlightPushData(123)).toBeUndefined();
    expect(parseFlightPushData(null)).toBeUndefined();
  });

  it('parses Symbol type', () => {
    const result = parseFlightPushData('foo:"$Ssymbol"');
    expect(result[0]).toMatchObject({ type: 'Symbol', key: 'foo', value: '$Ssymbol' });
  });

  it('parses Instance type (valid JSON)', () => {
    const result = parseFlightPushData('bar:I[1,2,3]');
    expect(result[0]).toMatchObject({ type: 'Instance', key: 'bar', content: [1, 2, 3] });
  });

  it('parses Instance type (invalid JSON)', () => {
    const result = parseFlightPushData('bar:I[notjson]');
    expect(result[0]).toMatchObject({ type: 'Instance', key: 'bar', raw: 'I[notjson]' });
  });

  it('parses Text type', () => {
    const result = parseFlightPushData('baz:T"hello"');
    expect(result[0]).toMatchObject({ type: 'Text', key: 'baz', value: 'hello' });
  });

  it('parses List type (valid JSON)', () => {
    const result = parseFlightPushData('qux:L[1,2]');
    expect(result[0]).toMatchObject({ type: 'List', key: 'qux', content: [1, 2] });
  });

  it('parses List type (invalid JSON)', () => {
    const result = parseFlightPushData('qux:L[notjson]');
    expect(result[0]).toMatchObject({ type: 'List', key: 'qux', raw: 'L[notjson]' });
  });

  it('parses Object type with valid JSON', () => {
    const result = parseFlightPushData('obj:O{"foo":1}');
    expect(result[0]).toMatchObject({ type: 'Object', key: 'obj', content: { foo: 1 } });
  });

  it('parses Object type with invalid JSON', () => {
    const result = parseFlightPushData('obj:O{foo:1}');
    expect(result[0]).toMatchObject({ type: 'Object', key: 'obj', raw: 'O{foo:1}' });
  });

  it('parses Data type (valid JSON)', () => {
    const result = parseFlightPushData('dat:{"a":1}');
    expect(result[0]).toMatchObject({ type: 'Data', key: 'dat', content: { a: 1 } });
  });

  it('parses Unknown type (invalid JSON)', () => {
    const result = parseFlightPushData('dat:notjson');
    expect(result[0]).toMatchObject({ type: 'Unknown', key: 'dat', value: 'notjson' });
  });

  it('skips lines that do not match', () => {
    const result = parseFlightPushData('badline\nfoo:"$Ssymbol"');
    expect(result.length).toBe(1);
    expect(result[0].type).toBe('Symbol');
  });

  // Next.js 16+ specific tests
  it('parses hexadecimal keys (Next.js 16+)', () => {
    const result = parseFlightPushData('a1b2:{"test":true}');
    expect(result[0]).toMatchObject({ type: 'Data', key: 'a1b2', content: { test: true } });
  });

  it('parses Hints type (Next.js 16+)', () => {
    const result = parseFlightPushData('hint:H["resource","preload"]');
    expect(result[0]).toMatchObject({
      type: 'Hints',
      key: 'hint',
      content: ['resource', 'preload'],
    });
  });

  it('parses Hints type with invalid JSON', () => {
    const result = parseFlightPushData('hint:H[notjson]');
    expect(result[0]).toMatchObject({ type: 'Hints', key: 'hint', raw: 'H[notjson]' });
  });

  it('parses Binary type (Next.js 16+)', () => {
    const result = parseFlightPushData('bin:BinaryData');
    expect(result[0]).toMatchObject({ type: 'Binary', key: 'bin', raw: 'BinaryData' });
  });

  it('parses Module type (Next.js 16+)', () => {
    const result = parseFlightPushData('mod:M{"id":"./module.js"}');
    expect(result[0]).toMatchObject({ type: 'Module', key: 'mod', content: { id: './module.js' } });
  });

  it('parses Module type with invalid JSON', () => {
    const result = parseFlightPushData('mod:MnotValidJson');
    expect(result[0]).toMatchObject({ type: 'Module', key: 'mod', raw: 'MnotValidJson' });
  });

  it('parses Text with hex length format (Next.js 16+)', () => {
    const result = parseFlightPushData('txt:T5,hello');
    expect(result[0]).toMatchObject({ type: 'Text', key: 'txt', length: 5, value: 'hello' });
  });

  it('parses newer React symbol markers (e.g., $SR19)', () => {
    const result = parseFlightPushData('0:"$SR19"');
    expect(result[0]).toMatchObject({ type: 'Symbol', key: '0', value: '$SR19' });
  });

  it('respects the byte length prefix when the next row is on the same line', () => {
    const result = parseFlightPushData('1:T5,hello2:["a"]');
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ type: 'Text', key: '1', length: 5, value: 'hello' });
    expect(result[1]).toMatchObject({ type: 'Data', key: '2', content: ['a'] });
  });

  it('respects the byte length prefix when the text contains newlines', () => {
    // "hello\nworld" is 11 bytes (0xb)
    const result = parseFlightPushData('1:Tb,hello\nworld\n2:["a"]');
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ type: 'Text', key: '1', length: 11, value: 'hello\nworld' });
    expect(result[1]).toMatchObject({ type: 'Data', key: '2', content: ['a'] });
  });

  it('respects the byte length prefix with multi-byte UTF-8 characters', () => {
    // "héllo world" is 11 characters but 12 bytes (0xc)
    const result = parseFlightPushData('1:Tc,héllo world2:["a"]');
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ type: 'Text', key: '1', length: 12, value: 'héllo world' });
    expect(result[1]).toMatchObject({ type: 'Data', key: '2', content: ['a'] });
  });

  describe('extractFlightCallsFromScripts (F-01 UXSS regression)', () => {
    it('ignores non-executable JSON/LD+JSON/__NEXT_DATA__ script tags and never executes non-JSON JS payloads', () => {
      let pwned = false;
      globalThis.__f01_pwn = () => {
        pwned = true;
      };

      const scripts = [
        {
          id: '__NEXT_DATA__',
          type: 'application/json',
          textContent: '{"msg":"self.__next_f.push((globalThis.__f01_pwn(), [1, \\"evil\\"]))"}',
        },
        {
          id: '',
          type: 'application/ld+json',
          textContent: '{"name":"self.__next_f.push([1, \\"ld-json-ignored\\"])"}',
        },
        {
          id: '',
          type: 'text/javascript',
          textContent: 'self.__next_f.push((globalThis.__f01_pwn(), [1, "non-json-expr"]))',
        },
        {
          id: '',
          type: '',
          textContent: 'self.__next_f.push([1, "0:\\"legit\\"\\n"])',
        },
      ];

      const extracted = extractFlightCallsFromScripts(scripts);

      expect(pwned).toBe(false);
      expect(extracted).toEqual([[1, '0:"legit"\n']]);
      delete globalThis.__f01_pwn;
    });
  });

  describe('React 19 / Next.js 15-16+ extended Flight rows', () => {
    it('parses Error, Debug, Postpone, Console, Timing, explicit Symbol, and typed Hints rows', () => {
      const stream = [
        'e1:E{"digest":"NEXT_NOT_FOUND","message":"Not Found"}',
        'd1:D{"name":"ProductPage","env":"Server"}',
        'p1:P{"reason":"Dynamic data"}',
        'w1:W{"reason":"Postponed"}',
        'c1:C["log","server message"]',
        'n1:N123.45',
        's1:S"react.suspense"',
        'h1:HL["/_next/static/css/app.css","style"]',
      ].join('\n');

      const result = parseFlightPushData(stream);
      expect(result).toEqual([
        { type: 'Error', key: 'e1', content: { digest: 'NEXT_NOT_FOUND', message: 'Not Found' } },
        { type: 'Debug', key: 'd1', content: { name: 'ProductPage', env: 'Server' } },
        { type: 'Postpone', key: 'p1', content: { reason: 'Dynamic data' } },
        { type: 'Postpone', key: 'w1', content: { reason: 'Postponed' } },
        { type: 'Console', key: 'c1', content: ['log', 'server message'] },
        { type: 'Timing', key: 'n1', value: 123.45 },
        { type: 'Symbol', key: 's1', value: 'react.suspense' },
        {
          type: 'Hints',
          key: 'h1',
          hintType: 'L',
          content: ['/_next/static/css/app.css', 'style'],
        },
      ]);
    });
  });
});
