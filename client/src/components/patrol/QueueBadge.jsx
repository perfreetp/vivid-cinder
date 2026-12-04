import { useQueueCount } from '../../hooks/useOnline.js';

export default function QueueBadge() {
  const count = useQueueCount();
  if (count === 0) return <span className="queue-badge queue-empty">队列已同步</span>;
  return <span className="queue-badge queue-pending">未同步 {count} 条</span>;
}
