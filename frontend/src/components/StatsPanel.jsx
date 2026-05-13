import React from 'react';
import { SERVERS } from '../hooks/useLoadBalancer';
import styles from './StatsPanel.module.css';

export default function StatsPanel({ counts, total, activeServer }) {
  return (
    <div className={styles.panel}>
      {SERVERS.map((srv, i) => (
        <div
          key={srv.id}
          className={styles.card}
          style={{
            borderColor: activeServer === i ? srv.color : 'rgba(255,255,255,0.07)',
            boxShadow:   activeServer === i ? `0 0 16px ${srv.color}22` : 'none',
          }}
        >
          <div className={styles.dot}  style={{ background: srv.color }} />
          <div className={styles.info}>
            <span className={styles.name} style={{ color: srv.color }}>{srv.name}</span>
            <span className={styles.addr}>{srv.addr}</span>
          </div>
          <div className={styles.count} style={{ color: srv.color }}>
            {counts[i]}
          </div>
        </div>
      ))}
      <div className={styles.total}>
        <span className={styles.totalLabel}>total requests</span>
        <span className={styles.totalVal}>{total}</span>
      </div>
    </div>
  );
}
