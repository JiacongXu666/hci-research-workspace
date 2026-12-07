import { Monitor } from 'lucide-react';
import { IS_DEMO } from '../lib/deployment';

export function DemoNotice() {
  if (!IS_DEMO) return null;
  return <div className="demo-notice"><Monitor size={15} aria-hidden="true" /><span><strong>Interactive demo</strong> · Changes are saved in this browser. Live SDK logging runs with the local server.</span></div>;
}
