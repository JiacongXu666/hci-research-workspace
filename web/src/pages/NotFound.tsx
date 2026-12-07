import { Link } from '../lib/router';
import { SearchX } from 'lucide-react';
import { Page } from '../components/AppShell';
import { EmptyState } from '../components/ui';

export function NotFound({ section = 'Overview', to = '/' }: { section?: string; to?: string }) {
  return (
    <Page crumbs={[{ label: section, to }, { label: 'Not found' }]} title="Not found">
      <div className="card">
        <EmptyState title="This item doesn't exist" icon={<SearchX size={20} aria-hidden="true" />}>
          It may have been renamed. <Link to={to} className="link">Back to {section}</Link>
        </EmptyState>
      </div>
    </Page>
  );
}
