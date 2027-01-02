import { usageRows, type UsageReport } from '@/lib/usageData';

export function UsageReportTable({ report }: { report: UsageReport }) {
  return (
    <dl className="text-[13px]">
      {usageRows(report).map(({ field, label, value }) => (
        <div key={field} className="flex justify-between gap-4 border-b border-border py-1.5 last:border-b-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
