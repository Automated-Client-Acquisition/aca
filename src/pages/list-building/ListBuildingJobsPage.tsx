import { useState } from "react";
import { Plus, Radar } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { Button } from "@/components/ui/button";
import { JobList } from "@/components/list-building/JobList";
import { JobWizard } from "@/components/list-building/JobWizard";
import { useListBuildingJobs } from "@/hooks/useListBuilding";

export default function ListBuildingJobsPage() {
  const [wizardOpen, setWizardOpen] = useState(false);
  const { data: jobs = [], isLoading, isError, refetch } = useListBuildingJobs();

  return (
    <AppLayout
      header={
        <div className="ml-auto">
          <UserProfileMenu />
        </div>
      }
    >
      <div className="flex-1 p-8">
        <div className="max-w-[1400px] mx-auto space-y-6">
          <PageHeader
            icon={Radar}
            title="List Building"
            description="Native prospecting: discovery, DM ID, SMTP verification, ICP scoring"
            actions={!isError && jobs.length > 0 ? (
              <Button variant="outline" onClick={() => setWizardOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                New Job
              </Button>
            ) : undefined}
          />

          {isLoading ? (
            <p role="status" className="py-12 text-center text-muted-foreground">Loading jobs…</p>
          ) : isError ? (
            <SurfaceCard>
              <EmptyState concept="listBuilding" title="Couldn't load list-building jobs"
                actions={<Button variant="outline" onClick={() => refetch()}>Try again</Button>} />
            </SurfaceCard>
          ) : jobs.length === 0 ? (
            <SurfaceCard>
              <EmptyState concept="listBuilding" title="Build your first prospect list"
                description="Choose the companies and roles you want to reach, then find decision-makers and verify their work emails."
                actions={<Button variant="outline" onClick={() => setWizardOpen(true)}><Plus /> New job</Button>} />
            </SurfaceCard>
          ) : <JobList jobs={jobs} />}
        </div>
      </div>

      <JobWizard open={wizardOpen} onOpenChange={setWizardOpen} />
    </AppLayout>
  );
}
