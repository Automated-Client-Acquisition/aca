import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { SectionHeader, StatTile, SurfaceCard } from "@/components/surfaces";

/** The shared page pieces together, for the design reference page. */
export function SurfacesPreview() {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="mb-1 text-2xl font-semibold">Page pieces</h2>
        <p className="text-muted-foreground">PageHeader, SectionHeader, StatTile, SurfaceCard and EmptyState, as every page should use them.</p>
      </div>
      <SurfaceCard className="space-y-8 p-6">
        <PageHeader
          concept="tables"
          title="Tables"
          description="Find companies and people, then enrich them with emails, phones and AI columns."
          actions={<Button variant="cta"><Plus className="mr-1.5 h-4 w-4" />New table</Button>}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <StatTile label="Rows this month" value="12,480" delta="+18%" hint="Across 9 tables" />
          <StatTile label="Emails found" value="7,912" delta="63%" deltaTone="flat" hint="Of rows with a domain" />
          <StatTile label="Credits left" value="200K" delta="-4K today" deltaTone="down" hint="QuickEnrich" />
        </div>
        <div className="space-y-3">
          <SectionHeader concept="enrichment" title="Enrichment" description="Columns that fill themselves as rows arrive." actions={<Button variant="outline" size="sm">Add column</Button>} />
          <div className="grid gap-3 sm:grid-cols-2">
            <SurfaceCard interactive className="p-4 text-sm">A clickable card lifts on hover.</SurfaceCard>
            <SurfaceCard className="p-4 text-sm text-muted-foreground">A static card does not.</SurfaceCard>
          </div>
        </div>
        <SurfaceCard>
          <EmptyState
            concept="tables"
            title="Build your first table"
            description="Describe who you want to reach and preview real rows before anything is imported."
            actions={<><Button variant="cta"><Plus className="mr-1.5 h-4 w-4" />New table</Button><Button variant="outline">Import a CSV</Button></>}
          />
        </SurfaceCard>
      </SurfaceCard>
    </section>
  );
}
