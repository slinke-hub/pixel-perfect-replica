import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { sessionAccess } from "@/features/business/portal.functions";
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      sessionStorage.setItem("wahaj-next", location.href);
      throw redirect({ to: "/auth" });
    }
    if (location.pathname !== "/dashboard") {
      const { role } = await sessionAccess();
      if (role === "inactive" || (role === "employee" && location.pathname !== "/profile"))
        throw redirect({ to: "/dashboard" });
    }
  },
  component: Outlet,
});
