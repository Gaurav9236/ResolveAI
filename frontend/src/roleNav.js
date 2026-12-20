import {
  Home,
  PlusCircle,
  Ticket,
  BookOpen,
  LayoutDashboard,
  UserCheck,
  Sparkles,
  Split,
  BarChart3,
  GitBranch,
  FlaskConical,
  Settings,
  ShieldAlert,
  Users,
  Bell,
} from "lucide-react";

/**
 * Single source of truth for role-based navigation and default landing pages.
 */
export const ROLE_NAV = {
  student: [
    { id: "home", label: "Home", icon: Home },
    { id: "raise", label: "Raise a Ticket", icon: PlusCircle },
    { id: "my_tickets", label: "My Tickets", icon: Ticket },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "kb", label: "Help Center", icon: BookOpen },
    { id: "settings", label: "Settings", icon: Settings },
  ],
  reviewer: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "tickets", label: "Tickets", icon: Ticket },
    { id: "review", label: "Review Queue", icon: UserCheck },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "agent", label: "AI Agent", icon: Sparkles },
    { id: "flip", label: "Flip a Fact", icon: Split },
    { id: "kb", label: "Knowledge Base", icon: BookOpen },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "workflow", label: "Workflow", icon: GitBranch },
    { id: "safety", label: "Safety Arena", icon: ShieldAlert },
  ],
  admin: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "tickets", label: "Tickets", icon: Ticket },
    { id: "review", label: "Review Queue", icon: UserCheck },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "agent", label: "AI Agent", icon: Sparkles },
    { id: "flip", label: "Flip a Fact", icon: Split },
    { id: "kb", label: "Knowledge Base", icon: BookOpen },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "workflow", label: "Workflow", icon: GitBranch },
    { id: "safety", label: "Safety Arena", icon: ShieldAlert },
    { id: "users", label: "Users", icon: Users },
    { id: "tests", label: "Tests", icon: FlaskConical },
    { id: "settings", label: "Settings", icon: Settings },
  ],
};

export const DEFAULT_PAGE_BY_ROLE = {
  student: "home",
  reviewer: "overview",
  admin: "overview",
};

export function getNavForRole(role) {
  return ROLE_NAV[role] || ROLE_NAV.student;
}

export function getDefaultPageForRole(role) {
  return DEFAULT_PAGE_BY_ROLE[role] || "home";
}

export function canAccessPage(pageId, role) {
  if (pageId === "student_ticket_detail") return role === "student";
  if (pageId === "ticket_detail") return ["reviewer", "admin"].includes(role);
  const items = ROLE_NAV[role] || [];
  return items.some((n) => n.id === pageId);
}
