import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { SurfaceCard } from "@/components/surfaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EMPTY_LIBRARY_FILTERS, LIBRARY_TYPES, LibrarySignalFields } from "@/components/signals/LibrarySignalFields";
import { useCreateLibrarySignalTable, type LibrarySignalFilters } from "@/hooks/useDataTables";

const LOOKBACK = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
  { days: 180, label: "Last 6 months" },
];

function defaultName(f: LibrarySignalFilters) {
  const types = f.types.map((t) => LIBRARY_TYPES.find((x) => x.value === t)?.label ?? t);
  const what = types.length === 0 ? "Signals" : types.length <= 2 ? types.join(" and ") : `${types.length} signal types`;
  return f.countries.length === 1 ? `${what} in ${f.countries[0]}` : what;
}

/** New table > From the signal library: a table that fills itself from the public signal library. */
export default function LibrarySignalTableNew() {
  const navigate = useNavigate();
  const create = useCreateLibrarySignalTable();
  const [filters, setFilters] = useState<LibrarySignalFilters>(EMPTY_LIBRARY_FILTERS);
  const [name, setName] = useState("");
  const [sinceDays, setSinceDays] = useState(30);

  const submit = () =>
    create.mutate(
      { ...filters, name: name.trim() || defaultName(filters), sinceDays },
      { onSuccess: (id) => navigate(`/tables/${id}`) },
    );

  return (
    <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="container mx-auto max-w-3xl space-y-6 py-6">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/tables"><ArrowLeft className="mr-2 h-4 w-4" />Back to tables</Link>
        </Button>
        <PageHeader
          concept="signals"
          title="New table from the signal library"
          description="Funding rounds, hiring, acquisitions and leadership changes our signal engine finds every day. Pick the ones you want: the table starts with past matches and new ones are added every hour."
        />
        <SurfaceCard className="space-y-6 p-6">
          <LibrarySignalFields value={filters} onChange={setFilters} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Start with signals from</Label>
              <Select value={String(sinceDays)} onValueChange={(v) => setSinceDays(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LOOKBACK.map((o) => <SelectItem key={o.days} value={String(o.days)}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lib-name">Table name</Label>
              <Input id="lib-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultName(filters)} />
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="cta" onClick={submit} disabled={create.isPending}>
              {create.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Building table</> : "Build table"}
            </Button>
          </div>
        </SurfaceCard>
      </div>
    </AppLayout>
  );
}
