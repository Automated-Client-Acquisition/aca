import { AppLayout } from "@/components/AppLayout";
import { HubNav } from "@/components/hub/HubNav";
import { PageHeader } from "@/components/PageHeader";
import { ContentTabs } from "@/components/ContentTabs";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { WorkQueue } from "@/components/work/WorkQueue";

/** /work: what is waiting for the org's own agent (the agent task queue). */
export default function Work() {
  return (
    <AppLayout
      header={
        <div className="ml-auto">
          <UserProfileMenu />
        </div>
      }
    >
      <div className="flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-[1100px]">
          <ContentTabs />
          <PageHeader
            className="mb-5"
            concept="work"
            title="Agent queue"
            description="What is waiting for your agent: posts to write, soonest first. Your Claude picks these up with /aca:work or aca work."
          />
          <HubNav className="mb-6" />
          <WorkQueue />
        </div>
      </div>
    </AppLayout>
  );
}
