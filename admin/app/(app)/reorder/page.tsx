"use client";

import { Button } from "@heroui/react";
import { Empty, ErrorNote, Loading, PageHeader, Panel } from "@/components/ui";
import type { Dashboard } from "@/lib/api";
import { ml } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function ReorderPage() {
  const { data, error, loading } = useApi<Dashboard>("/admin/dashboard");

  function downloadCsv() {
    if (!data) return;
    const csv = [
      "label,availableMl,reorderPointMl,daysOfCover,suggestedOrderMl",
      ...data.belowReorderPoint.map((row) =>
        [
          `"${row.label.replace(/"/g, '""')}"`,
          row.availableMl,
          row.reorderPointMl,
          row.daysOfCover,
          row.suggestedOrderMl,
        ].join(","),
      ),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "reorder-worksheet.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <>
      <PageHeader
        title="Reorder worksheet"
        eyebrow="Below reorder point"
        actions={
          <Button variant="primary" onPress={downloadCsv} isDisabled={!data || loading || !!error}>
            Download CSV
          </Button>
        }
      />
      <ErrorNote>{error?.message}</ErrorNote>
      {loading && !data && <Loading />}
      {data && (
        <Panel padded={false}>
          {data.belowReorderPoint.length === 0 ? (
            <Empty>Every fragrance is above its reorder point.</Empty>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Fragrance</th>
                  <th scope="col" className="right">Available</th>
                  <th scope="col" className="right">Reorder point</th>
                  <th scope="col" className="right">Days of cover</th>
                  <th scope="col" className="right">Suggested order</th>
                </tr>
              </thead>
              <tbody>
                {data.belowReorderPoint.map((row) => (
                  <tr key={row.poolId}>
                    <td>{row.label}</td>
                    <td className="right num">{ml(row.availableMl)}</td>
                    <td className="right num">{ml(row.reorderPointMl)}</td>
                    <td className="right num">{row.daysOfCover === null ? "—" : `${row.daysOfCover} days`}</td>
                    <td className="right num font-medium">{ml(row.suggestedOrderMl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}
    </>
  );
}
