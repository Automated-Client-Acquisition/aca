import { AlertTriangle, Check, ChevronsUpDown, Lock } from "lucide-react";
import type { CSSProperties } from "react";
import { NavLink } from "@/components/NavLink";
import { CONCEPTS, type Concept } from "@/components/glyphs/concepts";
import { GlyphTile, TONE_HOVER } from "@/components/glyphs/GlyphTile";
import { useLocation } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useUserOrganizations } from "@/hooks/useUserOrganizations";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { useFeatureAccess, UPGRADE_URL } from "@/hooks/useFeatureAccess";
import { useOrganizationQuota } from "@/hooks/useOrganizationQuota";
import { useUnreadConversationCount } from "@/hooks/crm/useConversations";
import { useSendingHealth } from "@/hooks/useSendingHealth";
import { Progress } from "@/components/ui/progress";
import type { FeatureName, PlanTier } from "@/types/admin";
import { PLAN_TIERS, formatLimit, isUnlimited } from "@/types/admin";

interface NavItem {
  /** Its glyph and tone, shared with the page header (src/components/glyphs/concepts.ts). */
  concept: Concept;
  label: string;
  href: string;
  feature?: FeatureName; // If set, this item requires the feature
  /** Extra path prefix that should also light this item up. NavLink highlights
   *  descendants of `href` only, so an item whose detail pages are SIBLINGS of
   *  its list page (for example a list at /things and detail at
   *  /thing/:id) needs this to stay highlighted on the detail page. */
  activeMatch?: string | string[];
}

function matchesActive(item: NavItem, pathname: string): boolean {
  if (!item.activeMatch) return false;
  const prefixes = Array.isArray(item.activeMatch) ? item.activeMatch : [item.activeMatch];
  return prefixes.some((p) => pathname.startsWith(p));
}

/** A nav row: a quiet hover, and the current page raised as a white pill. */
const NAV_ITEM = "group/nav transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground";
const NAV_ACTIVE =
  "bg-background font-medium text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.06),0_0_0_1px_hsl(var(--border)/0.7)] hover:bg-background dark:bg-white/[0.07] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.08)] dark:hover:bg-white/[0.07]";

/**
 * The collapsed sidebar is an icon rail, so it runs wider than shadcn's 3rem
 * default and its buttons and glyphs are a size up from the expanded list.
 * Pass this as the SidebarProvider style wherever AppSidebar is mounted.
 */
export const APP_SIDEBAR_STYLE = { "--sidebar-width-icon": "3.5rem" } as CSSProperties;
const RAIL_BUTTON = "group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:!p-1.5";

/** The item's glyph: muted until hovered (then its own color), and on its soft tile when it is the current page. */
function NavGlyph({ concept, active }: { concept: Concept; active: boolean }) {
  const c = CONCEPTS[concept];
  const { state, isMobile } = useSidebar();
  const rail = state === "collapsed" && !isMobile;
  if (active) {
    return rail
      ? <GlyphTile glyph={c.glyph} tone={c.tone} size="sm" variant="soft" className="h-7 w-7 [&>svg]:h-[18px] [&>svg]:w-[18px]" />
      : <GlyphTile glyph={c.glyph} tone={c.tone} size="xs" variant="soft" className="-my-0.5" />;
  }
  return (
    <span className={cn("grid shrink-0 place-items-center text-muted-foreground transition-colors", rail ? "h-7 w-7" : "h-[22px] w-[22px]", TONE_HOVER[c.tone])}>
      <c.glyph className={rail ? "h-5 w-5" : "h-4 w-4"} />
    </span>
  );
}

// ============================================================
// CONTENT half — produce & publish content
// ============================================================

// Content is two screens (tasks/content-nav-plan.md): Strategy (what we say:
// angles, formats, briefs, ideas, research, voice, the brand kit) and Calendar
// (what goes out: the schedule, runs, saved pieces, posting plans, the agent
// queue). Blueprints have no screen: Claude runs them. Detail pages keep their
// own URLs, so each item also claims those prefixes.
const contentItems: NavItem[] = [
  { concept: "strategy", label: "Strategy", href: "/strategy", activeMatch: "/strategy" },
  { concept: "calendar", label: "Calendar", href: "/calendar", activeMatch: ["/calendar", "/autopilots/", "/blueprints", "/jobs/"] },
];

// ============================================================
// ACQUISITION half — find, contact & manage leads
// ============================================================

// BUILD — the things that do the work: Tables (people and companies, with
// enrichment and agent columns), Automations (every proactive multi-channel
// automation, regardless of channel: campaigns, email sequences and workflows,
// including lead magnet delivery; their list routes redirect to /automations
// and their editors keep their own URLs, so the item claims those prefixes)
// and Agents (research agents that fill a column or a workflow step, and
// conversation agents that answer replies in the Inbox).
const buildItems: NavItem[] = [
  { concept: "tables", label: "Tables", href: "/tables", activeMatch: "/tables" },
  {
    concept: "automations", label: "Automations", href: "/automations",
    activeMatch: ["/automations", "/campaigns", "/email/sequences", "/email/analytics", "/workflows", "/sequences"],
  },
  { concept: "aiAgents", label: "Agents", href: "/ai-agents", activeMatch: "/ai-agents" },
];

// CRM — who you're talking to: the Inbox, Audiences and Deals.
const crmItems: NavItem[] = [
  { concept: "inbox", label: "Inbox", href: "/inbox", feature: "messaging" },
  { concept: "audiences", label: "Audiences", href: "/audiences", activeMatch: "/audiences" },
  { concept: "deals", label: "Deals", href: "/deals", activeMatch: "/deals" },
  // No Signals item: a signal is a table source (New table > From a signal).
];

// Senders (LinkedIn & social) and Mailboxes are setup, not daily work: they
// live in Settings > Sending. The Settings item below carries a warning dot
// when one of them needs reconnecting, so a broken sender isn't out of sight.

// Sidebar quota display component
function SidebarQuotaDisplay({ expanded }: { expanded: boolean }) {
  const { data: quota, isLoading } = useOrganizationQuota();
  const { currentOrganization } = useAuth();

  if (isLoading || !quota) return null;

  // Trial users came in via /get-started for outreach - the daily generation
  // quota + 'Upgrade to Pro' nag are content-side legacy UI and only confuse
  // them. The TrialBanner already handles their conversion moment.
  const subStatus = (currentOrganization as { subscription_status?: string } | null)?.subscription_status;
  if (subStatus === "trialing") return null;

  const planConfig = PLAN_TIERS[quota.planTier as PlanTier] ?? PLAN_TIERS.free;
  const dailyUnlimited = isUnlimited(quota.limits.daily_generations);
  const monthlyUnlimited = isUnlimited(quota.limits.monthly_generations);
  const dailyPercentage = dailyUnlimited
    ? 0
    : Math.min((quota.usage.daily.generations / quota.limits.daily_generations) * 100, 100);
  const isAtLimit = quota.isAtDailyLimit || quota.isAtMonthlyLimit;
  const isNearLimit = quota.isNearDailyLimit || quota.isNearMonthlyLimit;
  const isFreeUser = quota.planTier === "free";
  const isUnlimitedUser = dailyUnlimited && monthlyUnlimited;

  // Don't show anything for unlimited users (enterprise)
  if (isUnlimitedUser) {
    return null;
  }

  // Compact view when collapsed
  if (!expanded) {
    return (
      <div className="px-2 py-2">
        <div
          className={cn(
            "w-full h-2 rounded-full",
            isAtLimit
              ? "bg-red-500"
              : isNearLimit
              ? "bg-[hsl(var(--status-warning))]"
              : "bg-muted"
          )}
        >
          <div
            className={cn(
              "h-full rounded-full transition-all",
              isAtLimit
                ? "bg-red-600"
                : isNearLimit
                ? "bg-[hsl(var(--status-warning))]"
                : "bg-primary"
            )}
            style={{ width: `${dailyPercentage}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="px-3 py-2 space-y-2">
      {/* Usage progress */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Today's usage</span>
          <span className={cn("font-medium", isAtLimit && "text-red-500")}>
            {quota.usage.daily.generations}/{quota.limits.daily_generations}
          </span>
        </div>
        <Progress
          value={dailyPercentage}
          className={cn(
            "h-1.5",
            isAtLimit && "[&>div]:bg-red-500",
            isNearLimit && !isAtLimit && "[&>div]:bg-[hsl(var(--status-warning))]"
          )}
        />
      </div>

      {/* Warning message */}
      {isAtLimit && (
        <div className="flex items-center gap-1.5 text-xs text-red-500">
          <AlertTriangle className="w-3 h-3" />
          <span>Limit reached</span>
        </div>
      )}

      {/* Plan badge - single $67/mo tier, no upgrade upsell. */}
      <div className="flex items-center gap-2">
        <Badge variant="outline" className={cn("text-[10px]", planConfig.color)}>
          {planConfig.label}
        </Badge>
        {!monthlyUnlimited && (
          <span className="text-[10px] text-muted-foreground">
            {quota.usage.monthly.generations}/{quota.limits.monthly_generations} this month
          </span>
        )}
      </div>
    </div>
  );
}

// Renders one labelled sidebar group. Skips itself entirely when none of its
// items are visible (avoids empty labelled groups now that channels with
// different feature flags share a group). Handles the Inbox unread badge.
function NavGroup({
  label,
  items,
  isItemHidden,
  isItemLocked,
  open,
  unreadCount,
}: {
  label: string;
  items: NavItem[];
  isItemHidden: (item: NavItem) => boolean;
  isItemLocked: (item: NavItem) => boolean;
  open: boolean;
  unreadCount?: number;
}) {
  const { pathname } = useLocation();
  const visible = items.filter((item) => !isItemHidden(item));
  if (visible.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground/70">{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {visible.map((item) => {
            const locked = isItemLocked(item);
            const showUnread =
              item.label === "Inbox" && !locked && !!unreadCount && unreadCount > 0;
            return (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton asChild className={RAIL_BUTTON} tooltip={locked ? `${item.label} (Pro)` : item.label}>
                  {locked ? (
                    <a
                      href={UPGRADE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-3 py-2 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground rounded-md"
                    >
                      <Lock className="w-4 h-4 text-cta" />
                      <span>{item.label}</span>
                      {open && (
                        <Badge variant="outline" className="ml-auto text-[10px] py-0 px-1 border-cta/30 text-cta bg-cta/10">
                          Pro
                        </Badge>
                      )}
                    </a>
                  ) : (
                    <NavLink
                      to={item.href}
                      className={cn(NAV_ITEM, matchesActive(item, pathname) && NAV_ACTIVE)}
                      activeClassName={NAV_ACTIVE}
                    >
                      {({ isActive }) => (
                        <>
                          <NavGlyph concept={item.concept} active={isActive || matchesActive(item, pathname)} />
                          <span>{item.label}</span>
                          {showUnread && open && (
                            <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary/10 px-1.5 text-[10px] font-semibold tabular-nums text-primary">
                              {unreadCount > 99 ? "99+" : unreadCount}
                            </span>
                          )}
                          {showUnread && !open && (
                            <span className="absolute right-1 top-1 h-2 w-2 rounded-full border-2 border-sidebar bg-primary" />
                          )}
                        </>
                      )}
                    </NavLink>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

// Collapsing keeps an icon rail on every page (offcanvas hid the whole sidebar).
export function AppSidebar({ collapsible = "icon" }: { collapsible?: "offcanvas" | "icon" } = {}) {
  const { open } = useSidebar();
  const {
    currentOrganization,
    isAgency,
    isSuperAdmin,
    switchOrganization,
    userRole,
  } = useAuth();
  const { data: userOrganizations } = useUserOrganizations();
  const queryClient = useQueryClient();
  const { hasFeature, showUpgradePrompts } = useFeatureAccess();
  const { data: unreadCount } = useUnreadConversationCount(
    ['open', 'snoozed'],
    { excludeSent: true },
  );
  const { data: sendingHealth } = useSendingHealth();
  const sendingNeedsAttention =
    (hasFeature("linkedin_campaigns") && (sendingHealth?.brokenSenders ?? 0) > 0) ||
    (hasFeature("email_campaigns") && (sendingHealth?.disconnectedMailboxes ?? 0) > 0);

  // Check if a nav item should show locked state
  const isItemLocked = (item: NavItem) => {
    if (!item.feature) return false;
    return !hasFeature(item.feature) && showUpgradePrompts;
  };

  // Check if item should be hidden (client without access, no upgrade prompt)
  const isItemHidden = (item: NavItem) => {
    if (!item.feature) return false;
    return !hasFeature(item.feature) && !showUpgradePrompts;
  };

  // Get initials helper
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  // Get color based on ID
  const getColor = (id: string) => {
    const colors = [
      "bg-gradient-aca",
      "bg-gradient-to-br from-blue-500 to-cyan-500",
      "bg-gradient-to-br from-pink-500 to-rose-500",
      "bg-gradient-cta",
      "bg-gradient-to-br from-green-500 to-emerald-500",
    ];
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
      hash = id.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  };

  const handleOrgSwitch = async (orgId: string) => {
    const result = await switchOrganization(orgId);
    if (!result.error) {
      // Invalidate all queries to refetch data for the new org
      await queryClient.invalidateQueries();
    }
  };

  return (
    <Sidebar collapsible={collapsible}>
      {/* Header - Tenant Switcher */}
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:!p-1"
                >
                  {/* Find current org from userOrganizations to get logo_url */}
                  {(() => {
                    const currentOrgData = userOrganizations?.find(o => o.id === currentOrganization?.id);
                    const logoUrl = currentOrgData?.logo_url;
                    return logoUrl ? (
                      <img
                        key={`logo-${logoUrl}`}
                        src={logoUrl}
                        alt={currentOrganization?.name || ""}
                        className="h-8 w-8 shrink-0 rounded-[9px] object-cover ring-1 ring-black/5 dark:ring-white/10"
                      />
                    ) : (
                      <div
                        key={`initials-${currentOrganization?.id}`}
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-[13px] font-semibold tracking-tight text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35),inset_0_-1px_0_rgb(0_0_0/0.12),0_1px_2px_rgb(0_0_0/0.12)]",
                          currentOrganization ? getColor(currentOrganization.id) : "bg-gray-500"
                        )}
                      >
                        {currentOrganization ? getInitials(currentOrganization.name) : "??"}
                      </div>
                    );
                  })()}
                  <div className="flex flex-col gap-0.5 leading-none">
                    <span className="truncate text-[13px] font-semibold tracking-tight">{currentOrganization?.name || "Select Organization"}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {isAgency ? "Agency" : "Workspace"}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto !h-3.5 !w-3.5 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-[--radix-dropdown-menu-trigger-width] bg-popover"
                align="start"
              >
                {(userOrganizations || []).map((org) => (
                  <DropdownMenuItem
                    key={`${org.id}-${org.logo_url || 'no-logo'}`}
                    onClick={() => handleOrgSwitch(org.id)}
                    className="gap-3"
                  >
                    {org.logo_url ? (
                      <img
                        src={org.logo_url}
                        alt={org.name}
                        className="h-7 w-7 rounded-[8px] object-cover ring-1 ring-black/5 dark:ring-white/10"
                      />
                    ) : (
                      <div
                        className={cn(
                          "flex h-7 w-7 items-center justify-center rounded-[8px] text-xs font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.35),inset_0_-1px_0_rgb(0_0_0/0.12),0_1px_2px_rgb(0_0_0/0.12)]",
                          org.color
                        )}
                      >
                        {org.initials}
                      </div>
                    )}
                    <span className="flex-1">{org.name}</span>
                    {currentOrganization?.id === org.id && <Check className="w-4 h-4" />}
                  </DropdownMenuItem>
                ))}
                {(!userOrganizations || userOrganizations.length === 0) && (
                  <DropdownMenuItem disabled className="text-muted-foreground">
                    No organizations
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      {/* Content */}
      <SidebarContent>
        {/* Usage & Upgrade CTA */}
        <SidebarQuotaDisplay expanded={open} />

        {/* ===== CONTENT half — produce & publish ===== */}
        <NavGroup label="CREATE" items={contentItems} isItemHidden={isItemHidden} isItemLocked={isItemLocked} open={open} />

        {/* Divider between the two product halves */}
        <SidebarSeparator className="my-1" />

        {/* ===== ACQUISITION half — build the machine, then work the CRM ===== */}
        <NavGroup label="BUILD" items={buildItems} isItemHidden={isItemHidden} isItemLocked={isItemLocked} open={open} />
        <NavGroup label="CRM" items={crmItems} isItemHidden={isItemHidden} isItemLocked={isItemLocked} open={open} unreadCount={unreadCount} />

        {/* Agency Section - Only show for agencies or orgs with agency type */}
        {(isAgency || currentOrganization?.type === "agency") && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground/70">AGENCY</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className={RAIL_BUTTON} tooltip="Clients">
                    <NavLink to="/clients" className={NAV_ITEM} activeClassName={NAV_ACTIVE}>
                      {({ isActive }) => <><NavGlyph concept="clients" active={isActive} /><span>Clients</span></>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {/* Admin Section - Only for super admins */}
        {isSuperAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground/70">ADMIN</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className={RAIL_BUTTON} tooltip="Admin Dashboard">
                    <NavLink to="/admin" className={NAV_ITEM} activeClassName={NAV_ACTIVE}>
                      {({ isActive }) => <><NavGlyph concept="admin" active={isActive} /><span>Admin Dashboard</span></>}
                    </NavLink>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      {/* Footer */}
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className={RAIL_BUTTON}
              tooltip={sendingNeedsAttention ? "Settings: a sender or mailbox needs reconnecting" : "Settings"}
            >
              <NavLink to="/settings" className={NAV_ITEM} activeClassName={NAV_ACTIVE}>
                {({ isActive }) => (
                  <>
                    <NavGlyph concept="settings" active={isActive} />
                    <span>Settings</span>
                    {sendingNeedsAttention && (
                      <span
                        className={cn(
                          "rounded-full bg-amber-500",
                          open ? "ml-auto h-2 w-2" : "absolute right-1.5 top-1.5 h-2 w-2",
                        )}
                        aria-label="A sender or mailbox needs reconnecting"
                      />
                    )}
                  </>
                )}
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
