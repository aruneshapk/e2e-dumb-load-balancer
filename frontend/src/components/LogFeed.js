import React from 'react';
import styles from './LogFeed.module.css';

export default function LogFeed({ log }) {
  return (
    <div className={styles.feed}>
      <div className={styles.header}>
        <span className={styles.dot} />
        <span className={styles.label}>stdout</span>
      </div>
      <div className={styles.entries}>
        {log.length === 0 && (
          <div className={styles.empty}>click CLIENT to send requests…</div>
        )}
        {log.map((entry, i) => (
          <div
            key={entry.id}
            className={styles.entry}
            style={{ opacity: 1 - i * 0.15 }}
          >
            <span className={styles.prefix} style={{ color: entry.color }}>▶</span>
            <span className={styles.num}    style={{ color: entry.color }}>#{entry.num}</span>
            <span className={styles.text}>
              Forwarding to{' '}
              <span style={{ color: entry.color }}>"{entry.name}"</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
