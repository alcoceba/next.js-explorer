import React from 'react';
import { Context } from '../context/context';
import * as styles from './PageInfo.module.css';
import { DEFAULT_SIZE, ROUTER } from '../../helpers/constants';
import { summarizeFlightData } from '../utils/flightView';
import { formatSize } from '../utils/object';

function PageInfo() {
  const [{ appData }] = React.useContext(Context);
  const isAppRouter = appData.nextjsRouter === ROUTER.App;

  const flightSummary = React.useMemo(
    () => (isAppRouter ? summarizeFlightData(appData.nextjsPageData) : null),
    [isAppRouter, appData.nextjsPageData]
  );

  if (isAppRouter && flightSummary) {
    const breakdownEntries = Object.entries(flightSummary.countsByType);
    return (
      <table className={styles.info}>
        <tbody>
          <tr>
            <th scope="row">Payload Size</th>
            <td>
              <span aria-hidden="true">{flightSummary.totalSize > DEFAULT_SIZE ? '🔴' : '🟢'}</span>{' '}
              {formatSize(flightSummary.totalSize)}
            </td>
          </tr>
          <tr>
            <th scope="row">Total Chunks</th>
            <td>{flightSummary.totalChunks}</td>
          </tr>
          <tr>
            <th scope="row">Chunk Breakdown</th>
            <td>
              {breakdownEntries.length > 0 ? (
                <div className={styles.breakdown}>
                  {breakdownEntries.map(([type, count]) => (
                    <span key={type} className={styles.chip}>
                      {type}: {count}
                    </span>
                  ))}
                </div>
              ) : (
                'None'
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">Client Modules</th>
            <td>
              {flightSummary.clientModules.length > 0 ? (
                <ul className={styles.modules}>
                  {flightSummary.clientModules.map((mod) => (
                    <li key={mod} className={styles.entry} title={mod}>
                      {mod}
                    </li>
                  ))}
                </ul>
              ) : (
                'None detected'
              )}
            </td>
          </tr>
        </tbody>
      </table>
    );
  }

  const size = appData.pageDataSize;
  const keys = appData.pageDataKeys;
  const page = appData.nextjsPagePath;
  const query = appData.nextjsPageQuery;
  const assetPrefix = appData.nextjsPageAssetPrefix;
  return (
    <table className={styles.info}>
      <tbody>
        <tr>
          <th scope="row">Size</th>
          <td>
            <span aria-hidden="true">{size && size > DEFAULT_SIZE ? '🔴' : '🟢'}</span>{' '}
            {size / 1000} Kb / {keys} keys
          </td>
        </tr>
        <tr>
          <th scope="row">Page</th>
          <td>{page}</td>
        </tr>
        <tr>
          <th scope="row">Query</th>
          <td>{query && JSON.stringify(query)}</td>
        </tr>
        <tr>
          <th scope="row">Assets</th>
          <td>{assetPrefix}</td>
        </tr>
      </tbody>
    </table>
  );
}

export default PageInfo;
