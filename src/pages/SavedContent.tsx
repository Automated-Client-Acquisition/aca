import { useState } from "react";
import { AppLayout } from "@/components/AppLayout";
import { HubNav } from "@/components/hub/HubNav";
import { PageHeader } from "@/components/PageHeader";
import { ContentTabs } from "@/components/ContentTabs";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { SavedContentTable } from "@/components/saved-content/SavedContentTable";
import { UploadSavedContentDialog } from "@/components/saved-content/UploadSavedContentDialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FileText, Image, Video, Music, Bookmark } from "lucide-react";
import type { SavedContentType } from "@/types/savedContent";

type TabValue = "all" | SavedContentType;

export default function SavedContent() {
  const [activeTab, setActiveTab] = useState<TabValue>("all");
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);

  const contentTypeFilter = activeTab === "all" ? undefined : activeTab;

  return (
    <AppLayout
      header={
        <div className="ml-auto">
          <UserProfileMenu />
        </div>
      }
    >
      <div className="min-w-0 flex-1 p-4 sm:p-8">
        <div className="max-w-[1600px] mx-auto">
          <ContentTabs />
          <PageHeader
            className="mb-5"
            concept="saved"
            title="Saved content"
            description="Your library of saved posts, images, videos and audio to reuse."
          />
          <HubNav className="mb-6" />

          {/* Tabs */}
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabValue)} className="mb-6 overflow-x-auto">
            <TabsList aria-label="Saved content types">
              <TabsTrigger value="all" className="gap-2">
                <Bookmark className="hidden h-4 w-4 sm:block" />
                All
              </TabsTrigger>
              <TabsTrigger value="text" className="gap-2">
                <FileText className="hidden h-4 w-4 sm:block" />
                Text
              </TabsTrigger>
              <TabsTrigger value="image" className="gap-2">
                <Image className="hidden h-4 w-4 sm:block" />
                Images
              </TabsTrigger>
              <TabsTrigger value="video" className="gap-2">
                <Video className="hidden h-4 w-4 sm:block" />
                Videos
              </TabsTrigger>
              <TabsTrigger value="audio" className="gap-2">
                <Music className="hidden h-4 w-4 sm:block" />
                Audio
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Table */}
          <SavedContentTable contentType={contentTypeFilter} onUpload={() => setUploadDialogOpen(true)} />
        </div>
      </div>

      <UploadSavedContentDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
      />
    </AppLayout>
  );
}
