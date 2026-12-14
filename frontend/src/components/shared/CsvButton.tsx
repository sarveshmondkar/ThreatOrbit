import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadCsv } from '@/utils/csv';

export function CsvButton({ filename, rows }: { filename: string; rows: () => object[] }) {
  return (
    <Button size="xs" variant="ghost" onClick={() => downloadCsv(filename, rows() as Record<string, unknown>[])} aria-label={`Export ${filename}`}>
      <Download /> CSV
    </Button>
  );
}
