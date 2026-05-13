import React from 'react';
import styles from './Controls.module.css';

export default function Controls({ connected }) {
  return (
    <div className={styles.controls}>
      <div className={styles.status}>
        <span className={`${styles.dot} ${connected ? styles.online : styles.offline}`} />
        <span className={styles.statusText}>
          {connected ? 'connected to :8000' : 'waiting for Go server…'}
        </span>
      </div>
      <div className={styles.hint}>
        Click the <strong>CLIENT</strong> box on the canvas to route a request.
      </div>
    </div>
  );
}
