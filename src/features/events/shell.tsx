import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Languages,
  LogOut,
  Moon,
  Settings2,
  Sparkles,
  Sun,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "./auth-context";
import { usePreferences } from "./preferences-context";
import { toast } from "sonner";

function PreferenceItems() {
  const { language, appearance, setLanguage, setAppearance } = usePreferences();
  const isArabic = language === "ar";
  const changeLanguage = async (value: string) => {
    try {
      await setLanguage(value as "en" | "ar");
    } catch {
      toast.error(
        isArabic
          ? "تعذّر حفظ تفضيل اللغة. يُرجى المحاولة مرة أخرى."
          : "Unable to save the language preference. Please try again.",
      );
    }
  };
  const changeAppearance = async (value: string) => {
    try {
      await setAppearance(value as "light" | "dark" | "system");
    } catch {
      toast.error(
        isArabic
          ? "تعذّر حفظ تفضيل المظهر. يُرجى المحاولة مرة أخرى."
          : "Unable to save the appearance preference. Please try again.",
      );
    }
  };

  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Languages />
          {isArabic ? "اللغة" : "Language"}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={language} onValueChange={changeLanguage}>
            <DropdownMenuRadioItem value="en">English</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="ar">العربية</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Sun />
          {isArabic ? "المظهر" : "Appearance"}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={appearance} onValueChange={changeAppearance}>
            <DropdownMenuRadioItem value="light">
              <Sun />
              {isArabic ? "فاتح" : "Light"}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
              <Moon />
              {isArabic ? "داكن" : "Dark"}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">
              <Settings2 />
              {isArabic ? "النظام" : "System"}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}

function PreferencesMenu() {
  const { language } = usePreferences();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={language === "ar" ? "اللغة والمظهر" : "Language and appearance"}
        >
          <Settings2 className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <PreferenceItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccountMenu({ onSignOut }: { onSignOut: () => void }) {
  const { user } = useAccount();
  const { language } = usePreferences();
  const displayName = String(
    user?.user_metadata?.["display_name"] ??
      user?.user_metadata?.["full_name"] ??
      user?.email ??
      "W",
  );
  const initials = displayName.trim().slice(0, 1).toUpperCase();
  const avatarPath = String(user?.user_metadata?.["avatar_path"] ?? "");
  const [avatarUrl, setAvatarUrl] = useState("");
  useEffect(() => {
    let active = true;
    if (!avatarPath) {
      setAvatarUrl("");
      return;
    }
    supabase.storage
      .from("event-media")
      .createSignedUrl(avatarPath, 3600)
      .then(({ data, error }) => {
        if (active && !error && data?.signedUrl) setAvatarUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [avatarPath]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label={language === "ar" ? "فتح قائمة الحساب" : "Open account menu"}
        >
          <Avatar className="size-8 border border-border">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback>
              <span className="text-xs">{initials}</span>
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-xs text-muted-foreground">{user?.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <UserRound />
            {language === "ar" ? "ملفي الشخصي" : "My Profile"}
          </Link>
        </DropdownMenuItem>
        <PreferenceItems />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            onSignOut();
          }}
        >
          <LogOut />
          {language === "ar" ? "تسجيل الخروج" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Header() {
  const { user } = useAccount();
  const { language } = usePreferences();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isArabic = language === "ar";

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="site-header">
      <div className="shell flex items-center justify-between gap-4">
        <Link
          to="/"
          className="flex items-center gap-3"
          aria-label={isArabic ? "وهج - الرئيسية" : "WAHAJ home"}
        >
          <Sparkles className="size-6 text-primary" strokeWidth={1} />
          <span className="brand">
            WAHAJ<span className="text-primary">.</span>
          </span>
        </Link>
        <nav
          className="hidden md:flex items-center gap-9"
          aria-label={isArabic ? "التنقل الرئيسي" : "Main navigation"}
        >
          <Link to="/" className={`nav-link ${location.pathname === "/" ? "active" : ""}`}>
            {isArabic ? "اكتشف" : "Discover"}
          </Link>
          <Link
            to="/inspiration"
            className={`nav-link ${location.pathname === "/inspiration" ? "active" : ""}`}
          >
            {isArabic ? "الإلهام" : "Inspiration"}
          </Link>
          <Link
            to="/how-it-works"
            className={`nav-link ${location.pathname === "/how-it-works" ? "active" : ""}`}
          >
            {isArabic ? "كيف يعمل" : "How it works"}
          </Link>
          {user && (
            <Link to="/dashboard" className="nav-link">
              {isArabic ? "تصاميمي" : "My designs"}
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-2 sm:gap-4">
          {!user && <PreferencesMenu />}
          {user ? (
            <AccountMenu
              onSignOut={() => {
                void signOut();
              }}
            />
          ) : (
            <Link to="/auth" className="nav-link hidden sm:block">
              {isArabic ? "دخول" : "Sign in"}
            </Link>
          )}
          <Button asChild className="text-xs">
            <Link to="/create">
              {isArabic ? "صمم مناسبة" : "Create an event"}
              <ArrowUpRight className="size-3" />
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  const { language } = usePreferences();
  return (
    <footer className="border-t border-border">
      <div className="shell py-8 flex flex-wrap items-center justify-between gap-5">
        <Link to="/" className="brand text-xl">
          WAHAJ<span className="text-primary">.</span>
        </Link>
        <span className="text-xs text-muted-foreground">
          {language === "ar"
            ? "تخيلها بعناية. احتفل بجمال."
            : "Thoughtfully imagined. Beautifully celebrated."}
        </span>
        <span className="text-[10px] text-muted-foreground">© 2026 WAHAJ</span>
      </div>
    </footer>
  );
}
