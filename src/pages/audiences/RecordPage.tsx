import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { PersonRecord } from "@/components/audiences/PersonRecord";
import { CompanyRecord } from "@/components/audiences/CompanyRecord";

/** A person or company record at full width: where /people/:id, /contacts/:id and shared links land. */
export default function RecordPage() {
  const { id = "" } = useParams<{ id: string }>();
  const company = useLocation().pathname.startsWith("/audiences/c/");
  return (
    <AppLayout workspace disableScroll>
      <div className="flex h-full min-h-0 flex-col bg-background">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
          <SidebarTrigger className="md:hidden" />
          <Button asChild variant="ghost" size="sm" className="h-8 text-muted-foreground">
            <Link to={company ? "/audiences/companies" : "/audiences"}><ArrowLeft className="h-4 w-4" /> {company ? "Companies" : "Audiences"}</Link>
          </Button>
        </div>
        <div className="flex min-h-0 flex-1">
          {company ? <CompanyRecord key={id} companyId={id} variant="page" /> : <PersonRecord key={id} contactId={id} variant="page" />}
        </div>
      </div>
    </AppLayout>
  );
}
