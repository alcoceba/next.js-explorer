const textEncoder = new TextEncoder();

export const getObjSize = (obj) => obj && textEncoder.encode(JSON.stringify(obj)).length;
