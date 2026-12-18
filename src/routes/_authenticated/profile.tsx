import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Eye, EyeOff, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/features/events/auth-context";
import {
  usePreferences,
  type Appearance,
  type Language,
} from "@/features/events/preferences-context";
import { meta } from "@/features/events/model";
import { toast } from "sonner";
import { isValidImageFile } from "@/features/events/image-validation";
import { isSafeAvatarObjectPath } from "@/features/events/safe-storage-path";
import { deleteProfilePhoto, uploadProfilePhoto } from "@/features/events/generation.functions";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => meta("My profile", "Manage your WAHAJ profile and preferences."),
  component: ProfilePage,
});

// Translation data is exported so locale coverage tests assert the actual UI copy.
// eslint-disable-next-line react-refresh/only-export-components
export const profileTranslations = {
  en: {
    eyebrow: "YOUR ACCOUNT",
    title: "My profile",
    personal: "Personal information",
    name: "Display name",
    email: "Email address",
    photo: "Profile photo",
    choose: "Choose photo",
    save: "Save profile",
    security: "Security",
    password: "Change password",
    sendCode: "Send verification code",
    codeSent: "A verification code was sent to your confirmed email or phone.",
    code: "Verification code",
    newPassword: "New password",
    confirm: "Confirm new password",
    updatePassword: "Update password",
    language: "Language",
    appearance: "Appearance",
    light: "Light",
    dark: "Dark",
    system: "System",
    english: "English",
    arabic: "العربية",
    photoHint: "JPEG, PNG or WebP. Maximum 5 MB.",
    nameRequired: "Enter a display name.",
    passwordMismatch: "The passwords do not match.",
    passwordShort: "Use at least 8 characters.",
    invalidPhoto: "Choose a valid JPEG, PNG or WebP image under 5 MB.",
    saved: "Profile updated.",
    operationFailed: "We couldn't complete that change. Please try again.",
    passwordUpdated: "Password updated.",
    removePhoto: "Remove photo",
    sendAgain: "Send another code",
    namePlaceholder: "Your name",
  },
  ar: {
    operationFailed: "تعذّر إكمال التغيير. يُرجى المحاولة مرة أخرى.",
    eyebrow: "حسابك",
    title: "ملفي الشخصي",
    personal: "المعلومات الشخصية",
    name: "الاسم المعروض",
    email: "البريد الإلكتروني",
    photo: "الصورة الشخصية",
    choose: "اختر صورة",
    save: "حفظ الملف الشخصي",
    security: "الأمان",
    password: "تغيير كلمة المرور",
    sendCode: "إرسال رمز التحقق",
    codeSent: "أرسلنا رمز التحقق إلى بريدك أو هاتفك المؤكد.",
    code: "رمز التحقق",
    newPassword: "كلمة المرور الجديدة",
    confirm: "تأكيد كلمة المرور الجديدة",
    updatePassword: "تحديث كلمة المرور",
    language: "اللغة",
    appearance: "المظهر",
    light: "فاتح",
    dark: "داكن",
    system: "النظام",
    english: "English",
    arabic: "العربية",
    photoHint: "JPEG أو PNG أو WebP. الحد الأقصى 5 ميغابايت.",
    nameRequired: "أدخل اسماً معروضاً.",
    passwordMismatch: "كلمتا المرور غير متطابقتين.",
    passwordShort: "استخدم 8 أحرف على الأقل.",
    invalidPhoto: "اختر صورة JPEG أو PNG أو WebP صالحة بحجم أقل من 5 ميغابايت.",
    saved: "تم تحديث الملف الشخصي.",
    passwordUpdated: "تم تحديث كلمة المرور.",
    removePhoto: "إزالة الصورة",
    sendAgain: "إرسال رمز آخر",
    namePlaceholder: "اسمك",
  },
} as const;

async function validImage(file: File) {
  return isValidImageFile(file, 5 * 1024 * 1024);
}

function fileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Unable to read the selected image."));
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Unable to read the selected image."));
    reader.readAsDataURL(file);
  });
}

function ProfilePage() {
  const { user } = useAccount();
  const { language, appearance, setLanguage, setAppearance } = usePreferences();
  const text = profileTranslations[language];
  const userMetadata = user?.user_metadata;
  const nameFromAccount = String(
    userMetadata?.["display_name"] ?? userMetadata?.["full_name"] ?? "",
  );
  const [displayName, setDisplayName] = useState(nameFromAccount);
  const [savingProfile, setSavingProfile] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [busyPassword, setBusyPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const userId = user?.id;
  const avatarPath = String(userMetadata?.["avatar_path"] ?? "");

  useEffect(() => setDisplayName(nameFromAccount), [userId, nameFromAccount]);

  useEffect(() => {
    let active = true;
    if (!avatarPath || !userId || !isSafeAvatarObjectPath(userId, avatarPath)) {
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
  }, [avatarPath, userId]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!user || !displayName.trim()) {
      toast.error(text.nameRequired);
      return;
    }
    setSavingProfile(true);
    try {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ display_name: displayName.trim() })
        .eq("id", user.id);
      if (profileError) throw profileError;
      const { error } = await supabase.auth.updateUser({
        data: { display_name: displayName.trim() },
      });
      if (error) throw error;
      toast.success(text.saved);
    } catch {
      toast.error(text.operationFailed);
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePhoto() {
    if (!user || !photoFile) return;
    if (!(await validImage(photoFile))) {
      toast.error(text.invalidPhoto);
      return;
    }
    let uploadedPath: string | undefined;
    setBusyPhoto(true);
    try {
      const uploaded = await uploadProfilePhoto({
        data: { imageDataUrl: await fileAsDataUrl(photoFile) },
      });
      uploadedPath = uploaded.path;
      const { error: metadataError } = await supabase.auth.updateUser({
        data: { avatar_path: uploaded.path },
      });
      if (metadataError) throw metadataError;
      setAvatarUrl(uploaded.signedUrl);
      setPhotoFile(null);
      if (preview) URL.revokeObjectURL(preview);
      setPreview("");
      if (avatarPath && isSafeAvatarObjectPath(user.id, avatarPath)) {
        try {
          await deleteProfilePhoto({ data: { path: avatarPath } });
        } catch {
          // Keep the new profile photo even if cleanup of the previous private object fails.
        }
      }
      toast.success(language === "ar" ? "تم تحديث الصورة الشخصية." : "Profile photo updated.");
    } catch {
      if (uploadedPath) {
        try {
          await deleteProfilePhoto({ data: { path: uploadedPath } });
        } catch {
          // Failed cleanup leaves a private orphan; the public result remains generic.
        }
      }
      toast.error(text.operationFailed);
    } finally {
      setBusyPhoto(false);
    }
  }

  async function removePhoto() {
    if (!user || !avatarPath) return;
    setBusyPhoto(true);
    const { error } = await supabase.auth.updateUser({ data: { avatar_path: null } });
    if (error) toast.error(text.operationFailed);
    else {
      if (isSafeAvatarObjectPath(user.id, avatarPath)) {
        try {
          await deleteProfilePhoto({ data: { path: avatarPath } });
        } catch {
          toast.error(text.operationFailed);
        }
      }
      setAvatarUrl("");
      toast.success(language === "ar" ? "تمت إزالة الصورة." : "Profile photo removed.");
    }
    setBusyPhoto(false);
  }

  async function sendVerificationCode() {
    setBusyPassword(true);
    const { error } = await supabase.auth.reauthenticate();
    if (error) toast.error(text.operationFailed);
    else setVerificationSent(true);
    setBusyPassword(false);
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const code = String(form.get("nonce") ?? "").trim();
    const password = String(form.get("newPassword") ?? "");
    const confirm = String(form.get("confirmPassword") ?? "");
    if (password.length < 8) {
      toast.error(text.passwordShort);
      return;
    }
    if (password !== confirm) {
      toast.error(text.passwordMismatch);
      return;
    }
    setBusyPassword(true);
    const { error } = await supabase.auth.updateUser({ password, nonce: code });
    if (error) toast.error(text.operationFailed);
    else {
      setVerificationSent(false);
      (event.currentTarget as HTMLFormElement).reset();
      toast.success(text.passwordUpdated);
    }
    setBusyPassword(false);
  }

  async function changeLanguage(value: string) {
    try {
      await setLanguage(value as Language);
    } catch {
      toast.error(text.operationFailed);
    }
  }

  async function changeAppearance(value: string) {
    try {
      await setAppearance(value as Appearance);
    } catch {
      toast.error(text.operationFailed);
    }
  }

  const initials = (displayName || user?.email || "W").trim().slice(0, 1).toUpperCase();
  const passwordStrength = [
    newPassword.length >= 8,
    /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword),
    /\d/.test(newPassword),
    /[^A-Za-z0-9]/.test(newPassword),
  ].filter(Boolean).length;
  const strengthLabel =
    language === "ar"
      ? ["", "ضعيفة", "متوسطة", "جيدة", "قوية"][passwordStrength]
      : ["", "Weak", "Fair", "Good", "Strong"][passwordStrength];

  return (
    <main className="shell page-section profile-page" dir={language === "ar" ? "rtl" : "ltr"}>
      <p className="eyebrow mb-3">{text.eyebrow}</p>
      <h1 className="section-heading">{text.title}</h1>
      <div className="profile-grid mt-9">
        <section className="profile-panel">
          <h2 className="font-display text-2xl mb-6">{text.personal}</h2>
          <form onSubmit={saveProfile} className="space-y-5">
            <label className="field-label">
              {text.name}
              <input
                className="field mt-2"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                placeholder={text.namePlaceholder}
                required
              />
            </label>
            <label className="field-label">
              {text.email}
              <input
                className="field mt-2 opacity-70"
                value={user?.email ?? ""}
                readOnly
                aria-readonly="true"
              />
            </label>
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? <LoaderCircle className="animate-spin" /> : <Save />}
              {text.save}
            </Button>
          </form>
        </section>

        <section className="profile-panel">
          <h2 className="font-display text-2xl mb-6">{text.photo}</h2>
          <div className="flex flex-wrap items-center gap-5">
            {preview || avatarUrl ? (
              <img className="profile-avatar" src={preview || avatarUrl} alt={text.photo} />
            ) : (
              <div className="profile-avatar profile-initials" aria-label={text.photo}>
                {initials}
              </div>
            )}
            <div className="space-y-2">
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
                <Camera />
                {text.choose}
              </Button>
              {avatarPath && (
                <Button type="button" variant="ghost" onClick={removePhoto} disabled={busyPhoto}>
                  {text.removePhoto}
                </Button>
              )}
              <input
                ref={fileInput}
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (preview) URL.revokeObjectURL(preview);
                  setPhotoFile(file);
                  setPreview(URL.createObjectURL(file));
                }}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-4">{text.photoHint}</p>
          {photoFile && (
            <Button className="mt-5" type="button" onClick={savePhoto} disabled={busyPhoto}>
              {busyPhoto ? <LoaderCircle className="animate-spin" /> : <Save />}
              {text.save}
            </Button>
          )}
        </section>

        <section className="profile-panel scroll-mt-24" id="security">
          <h2 className="font-display text-2xl mb-6 flex items-center gap-3">
            <ShieldCheck className="size-5 text-primary" />
            {text.security}
          </h2>
          <h3 className="text-sm font-medium mb-4">{text.password}</h3>
          {!verificationSent ? (
            <Button
              type="button"
              variant="outline"
              onClick={sendVerificationCode}
              disabled={busyPassword}
            >
              {busyPassword ? <LoaderCircle className="animate-spin" /> : null}
              {text.sendCode}
            </Button>
          ) : (
            <form onSubmit={changePassword} className="space-y-5">
              <p className="text-xs text-muted-foreground" role="status">
                {text.codeSent}
              </p>
              <label className="field-label">
                {text.code}
                <input
                  className="field mt-2"
                  name="nonce"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                />
              </label>
              <label className="field-label">
                {text.newPassword}
                <span className="profile-password-wrap mt-2">
                  <input
                    className="field"
                    type={showPassword ? "text" : "password"}
                    name="newPassword"
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="profile-password-toggle"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={
                      language === "ar"
                        ? "إظهار كلمة المرور"
                        : showPassword
                          ? "Hide password"
                          : "Show password"
                    }
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </button>
                </span>
                <span className="profile-password-strength" aria-live="polite">
                  {newPassword && (
                    <>
                      <span
                        className="profile-strength-meter"
                        role="progressbar"
                        aria-label={language === "ar" ? "قوة كلمة المرور" : "Password strength"}
                        aria-valuemin={0}
                        aria-valuemax={4}
                        aria-valuenow={passwordStrength}
                      >
                        {[1, 2, 3, 4].map((level) => (
                          <i key={level} className={level <= passwordStrength ? "is-filled" : ""} />
                        ))}
                      </span>
                      <span>
                        {language === "ar"
                          ? `القوة: ${strengthLabel}`
                          : `Strength: ${strengthLabel}`}
                      </span>
                    </>
                  )}
                </span>
              </label>
              <label className="field-label">
                {text.confirm}
                <span className="profile-password-wrap mt-2">
                  <input
                    className="field"
                    type={showConfirmation ? "text" : "password"}
                    name="confirmPassword"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="profile-password-toggle"
                    onClick={() => setShowConfirmation((value) => !value)}
                    aria-label={
                      language === "ar"
                        ? "إظهار تأكيد كلمة المرور"
                        : showConfirmation
                          ? "Hide password confirmation"
                          : "Show password confirmation"
                    }
                  >
                    {showConfirmation ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </label>
              <div className="flex gap-3">
                <Button type="submit" disabled={busyPassword}>
                  {busyPassword ? <LoaderCircle className="animate-spin" /> : null}
                  {text.updatePassword}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={sendVerificationCode}
                  disabled={busyPassword}
                >
                  {text.sendAgain}
                </Button>
              </div>
            </form>
          )}
        </section>

        <section className="profile-panel">
          <h2 className="font-display text-2xl mb-6">
            {text.language} &amp; {text.appearance}
          </h2>
          <label className="field-label">
            {text.language}
            <select
              className="field mt-2"
              value={language}
              onChange={(event) => changeLanguage(event.target.value)}
            >
              <option value="en">{text.english}</option>
              <option value="ar">{text.arabic}</option>
            </select>
          </label>
          <label className="field-label mt-5">
            {text.appearance}
            <select
              className="field mt-2"
              value={appearance}
              onChange={(event) => changeAppearance(event.target.value)}
            >
              <option value="system">{text.system}</option>
              <option value="light">{text.light}</option>
              <option value="dark">{text.dark}</option>
            </select>
          </label>
        </section>
      </div>
    </main>
  );
}
