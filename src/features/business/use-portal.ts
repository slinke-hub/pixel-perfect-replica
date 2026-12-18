import { useQuery } from "@tanstack/react-query";
import { useAccount } from "@/features/events/auth-context";
import { sessionAccess } from "./portal.functions";

export const protectedQuery = { retry: false, gcTime: 0, refetchOnWindowFocus: true } as const;

export function usePortal() {
  const { user } = useAccount();
  const access = useQuery({
    ...protectedQuery,
    queryKey: ["business", "access", user?.id],
    queryFn: () => sessionAccess(),
    enabled: !!user,
    staleTime: 10000,
  });
  return { user, access, permissions: access.isError ? undefined : access.data };
}
