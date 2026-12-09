import { FormEvent, useState } from "react"
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react"
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"
import Brand from "../components/Brand"
import {
  registerWithInvite,
  requestSignupCode,
  signIn,
  verifySignupCode,
  type AccountRole,
} from "../lib/api"

const roleConfig = {
  user: {
    label: "User",
    signInTitle: "Welcome back",
    signInSubtitle:
      "Sign in to manage your donations and follow every handoff.",
    signUpTitle: "Create your account",
    signUpSubtitle: "Verify your email address and create a secure password.",
    icon: UserRound,
    panelTitle: "Your giving journey, all in one place.",
    panelCopy:
      "Track item reviews, NGO acceptance and delivery progress with clear updates.",
    points: [
      "Create and manage donations",
      "Track item-level status",
      "See NGO acceptance updates",
    ],
    badge: "Public user access",
    fieldLabel: "Email address",
    placeholder: "you@example.com",
  },
  ngo: {
    label: "NGO partner",
    signInTitle: "Partner sign in",
    signInSubtitle: "Access your verified organisation workspace.",
    signUpTitle: "Activate NGO access",
    signUpSubtitle:
      "Use the organisation access key issued by Give U Forward to begin verification.",
    icon: Building2,
    panelTitle: "Match the right support to the right need.",
    panelCopy:
      "Review verified items, accept fully or partially, and coordinate beneficiary delivery.",
    points: [
      "Browse reviewed donations",
      "Accept or decline per item",
      "Coordinate fulfilment",
    ],
    badge: "Verified NGOs only",
    fieldLabel: "Organisation email",
    placeholder: "team@organisation.org",
  },
  admin: {
    label: "Staff",
    signInTitle: "Staff sign in",
    signInSubtitle: "Secure access for authorised Give U Forward team members.",
    signUpTitle: "Activate staff account",
    signUpSubtitle:
      "Staff accounts require a single-use access key issued by the platform administrator.",
    icon: ShieldCheck,
    panelTitle: "Careful review keeps every handoff trusted.",
    panelCopy:
      "Inspect item photos and details, complete the quality checklist, then make the review decision.",
    points: [
      "Use the human review checklist",
      "Approve or reject per item",
      "Oversee safe operations",
    ],
    badge: "Invite-only access",
    fieldLabel: "Work email",
    placeholder: "name@giveuforward.org",
  },
} as const

type Role = keyof typeof roleConfig
type Mode = "signin" | "signup"

const inputClass =
  "min-h-14 w-full rounded-xl border border-[#D8E2DA] bg-[#FAFCFA] pl-12 pr-4 text-[15px] outline-none transition placeholder:text-[#A0AAA3] focus:border-[#24834B] focus:bg-white focus:ring-4 focus:ring-[#24834B]/10"

export default function LoginPage() {
  const { role } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialMode =
    searchParams.get("mode") === "signup" ? "signup" : "signin"
  const [mode, setMode] = useState<Mode>(initialMode)
  const [showPassword, setShowPassword] = useState(false)
  const [notice, setNotice] = useState("")
  const [otpRequested, setOtpRequested] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  if (!role || !(role in roleConfig)) {
    return <Navigate to="/" replace />
  }

  const config = roleConfig[(role as Role)]
  const Icon = config.icon
  const isSignUp = mode === "signup"

  function changeMode(nextMode: Mode) {
    setMode(nextMode)
    setNotice("")
    setShowPassword(false)
    setOtpRequested(false)
    setSearchParams(nextMode === "signup" ? { mode: "signup" } : {}, {
      replace: true,
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const name = String(formData.get("name") ?? "").trim()
    const identifier = String(formData.get("email") ?? "").trim()
    setSubmitting(true)
    setNotice("")
    try {
      if (!isSignUp) {
        const result = await signIn({
          role: role as AccountRole,
          identifier,
          password: String(formData.get("password") ?? ""),
        })
        localStorage.setItem("guf_access_token", result.access_token)
        navigate("/dashboard", { replace: true })
      } else if (role === "user" && !otpRequested) {
        const result = await requestSignupCode(identifier)
        setOtpRequested(true)
        setNotice(
          result.delivery === "email"
            ? "Verification code sent. Check your email inbox and spam folder."
            : "Email delivery is not configured yet. Check the FastAPI terminal for the development code.",
        )
      } else if (role === "user") {
        const result = await verifySignupCode({
          identifier,
          code: String(formData.get("code") ?? "").trim(),
          name,
          password: String(formData.get("password") ?? ""),
        })
        localStorage.setItem("guf_access_token", result.access_token)
        navigate("/dashboard", { replace: true })
      } else {
        const result = await registerWithInvite(role as "ngo" | "admin", {
          name,
          email: identifier,
          registration_number:
            String(formData.get("registrationNumber") ?? "").trim() ||
            undefined,
          access_key: String(formData.get("accessKey") ?? ""),
          password: String(formData.get("password") ?? ""),
        })
        setNotice(result.message)
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "The request could not be completed",
      )
    } finally {
      setSubmitting(false)
    }
  }

  function handleRecovery() {
    setNotice(
      "Password recovery is not available yet. Contact your coordinator for help.",
    )
  }

  return (
    <main className="min-h-screen bg-[#F7FAF7] p-3 text-[#17251C] sm:p-5">
      <div className="mx-auto grid min-h-[calc(100vh-24px)] max-w-[1500px] overflow-hidden rounded-[26px] border border-[#DDE7DF] bg-white shadow-[0_24px_80px_rgba(23,37,28,0.08)] sm:min-h-[calc(100vh-40px)] lg:grid-cols-[0.92fr_1.08fr]">
        <section className="auth-panel-enter relative hidden overflow-hidden bg-[#183522] p-12 text-white lg:flex lg:flex-col xl:p-16">
          <div className="absolute inset-0 opacity-[0.08] [background-image:radial-gradient(circle_at_center,white_1px,transparent_1px)] [background-size:26px_26px]" />
          <div className="auth-orbit absolute -bottom-40 -right-32 size-[520px] rounded-full border-[90px] border-[#4FAA6B]/20" />
          <div className="auth-orbit auth-orbit-small absolute -left-20 top-28 size-52 rounded-full border border-[#80D59C]/15" />
          <div className="relative z-10">
            <Brand light />
          </div>
          <div className="relative z-10 my-auto max-w-[520px] py-16">
            <span className="grid size-14 place-items-center rounded-2xl bg-[#80D59C]/15 text-[#80D59C] ring-1 ring-[#80D59C]/20">
              <Icon size={27} strokeWidth={1.8} />
            </span>
            <h1 className="mt-8 text-5xl font-extrabold leading-[1.02] tracking-[-0.055em] xl:text-6xl">
              {config.panelTitle}
            </h1>
            <p className="mt-6 max-w-[480px] text-lg leading-8 text-[#B9C8BE]">
              {config.panelCopy}
            </p>
            <ul className="mt-9 space-y-4">
              {config.points.map((point) => (
                <li
                  key={point}
                  className="flex items-center gap-3 text-sm font-bold text-[#E8F1EA]"
                >
                  <span className="grid size-6 place-items-center rounded-full bg-[#80D59C]/15 text-[#80D59C]">
                    <Check size={14} strokeWidth={2.5} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <p className="relative z-10 text-xs font-semibold text-white/45">
            Every donation moves someone forward.
          </p>
        </section>

        <section className="flex min-h-full flex-col px-5 py-6 sm:px-10 sm:py-8 lg:px-16 xl:px-24">
          <div className="flex items-center justify-between lg:justify-end">
            <div className="lg:hidden">
              <Brand compact />
            </div>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-[#65756A] transition-colors hover:bg-[#F0F5F1] hover:text-[#24834B] focus-visible:outline-2 focus-visible:outline-[#24834B]"
            >
              <ArrowLeft size={17} />
              Back to home
            </Link>
          </div>

          <div className="auth-form-enter mx-auto my-auto w-full max-w-[500px] py-10">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#EDF5EF] px-3 py-2 text-xs font-extrabold uppercase tracking-[0.12em] text-[#24834B]">
              <LockKeyhole size={14} />
              {config.badge}
            </div>

            <div
              className="mt-6 grid grid-cols-2 rounded-xl bg-[#F0F5F1] p-1"
              role="tablist"
              aria-label={`${config.label} account access`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={!isSignUp}
                onClick={() => changeMode("signin")}
                className={`min-h-11 rounded-[10px] text-sm font-extrabold transition ${
                  !isSignUp
                    ? "bg-white text-[#17251C] shadow-sm"
                    : "text-[#65756A] hover:text-[#24834B]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isSignUp}
                onClick={() => changeMode("signup")}
                className={`min-h-11 rounded-[10px] text-sm font-extrabold transition ${
                  isSignUp
                    ? "bg-white text-[#17251C] shadow-sm"
                    : "text-[#65756A] hover:text-[#24834B]"
                }`}
              >
                Sign up
              </button>
            </div>

            <h2 className="mt-7 text-4xl font-extrabold tracking-[-0.05em] sm:text-5xl">
              {isSignUp ? config.signUpTitle : config.signInTitle}
            </h2>
            <p className="mt-3 text-base leading-7 text-[#65756A]">
              {isSignUp ? config.signUpSubtitle : config.signInSubtitle}
            </p>

            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              {isSignUp && (
                <div>
                  <label
                    htmlFor="name"
                    className="mb-2 block text-sm font-extrabold text-[#34453A]"
                  >
                    {role === "ngo"
                      ? "Registered organisation name"
                      : "Full name"}
                  </label>
                  <div className="relative">
                    {role === "ngo" ? (
                      <Building2
                        size={18}
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                      />
                    ) : (
                      <UserRound
                        size={18}
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                      />
                    )}
                    <input
                      id="name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder={
                        role === "ngo"
                          ? "Organisation legal name"
                          : "Your full name"
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-extrabold text-[#34453A]"
                >
                  {config.fieldLabel}
                </label>
                <div className="relative">
                  <Mail
                    size={18}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                  />
                  <input
                    id="email"
                    name="email"
                    type={role === "user" && !isSignUp ? "text" : "email"}
                    autoComplete={role === "user" ? "username" : "email"}
                    required
                    placeholder={config.placeholder}
                    className={inputClass}
                  />
                </div>
              </div>

              {isSignUp && role === "ngo" && (
                <div>
                  <label
                    htmlFor="registrationNumber"
                    className="mb-2 block text-sm font-extrabold text-[#34453A]"
                  >
                    NGO registration number
                  </label>
                  <div className="relative">
                    <IdCard
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                    />
                    <input
                      id="registrationNumber"
                      name="registrationNumber"
                      type="text"
                      required
                      placeholder="Enter registration number"
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {isSignUp && role !== "user" && (
                <div>
                  <label
                    htmlFor="accessKey"
                    className="mb-2 block text-sm font-extrabold text-[#34453A]"
                  >
                    Company-issued access key
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                    />
                    <input
                      id="accessKey"
                      name="accessKey"
                      type="password"
                      autoComplete="one-time-code"
                      required
                      placeholder="Enter your single-use access key"
                      className={inputClass}
                    />
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#7A887F]">
                    Access keys are issued directly by Give U Forward and must
                    be validated securely by the server.
                  </p>
                </div>
              )}

              {isSignUp && role === "user" && otpRequested && (
                <div>
                  <label
                    htmlFor="code"
                    className="mb-2 block text-sm font-extrabold text-[#34453A]"
                  >
                    Verification code
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                    />
                    <input
                      id="code"
                      name="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      minLength={6}
                      maxLength={6}
                      required
                      placeholder="Enter your 6-digit code"
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {isSignUp && (role !== "user" || otpRequested) && (
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-2 block text-sm font-extrabold text-[#34453A]"
                  >
                    Create password
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                    />
                    <input
                      id="new-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      placeholder="Use at least 12 characters"
                      className={`${inputClass} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((current) => !current)}
                      className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-[#65756A] hover:bg-[#EDF5EF] focus-visible:outline-2 focus-visible:outline-[#24834B]"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              )}

              {!isSignUp && (
                <>
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <label
                        htmlFor="password"
                        className="text-sm font-extrabold text-[#34453A]"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={handleRecovery}
                        className="min-h-9 rounded-lg px-2 text-xs font-extrabold text-[#24834B] hover:bg-[#EDF5EF] focus-visible:outline-2 focus-visible:outline-[#24834B]"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound
                        size={18}
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#849188]"
                      />
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        placeholder="Enter your password"
                        className={`${inputClass} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((current) => !current)}
                        className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-[#65756A] hover:bg-[#EDF5EF] focus-visible:outline-2 focus-visible:outline-[#24834B]"
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                      >
                        {showPassword ? (
                          <EyeOff size={18} />
                        ) : (
                          <Eye size={18} />
                        )}
                      </button>
                    </div>
                  </div>

                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-[#526259]">
                    <input
                      type="checkbox"
                      name="remember"
                      className="size-4.5 rounded border-[#C5D2C8] accent-[#24834B]"
                    />
                    Keep me signed in on this device
                  </label>
                </>
              )}

              {isSignUp && (
                <label className="flex cursor-pointer items-start gap-3 text-xs leading-5 text-[#65756A]">
                  <input
                    type="checkbox"
                    name="terms"
                    required
                    className="mt-0.5 size-4.5 shrink-0 rounded border-[#C5D2C8] accent-[#24834B]"
                  />
                  I confirm these details are accurate and agree to responsible
                  use of the Give U Forward platform.
                </label>
              )}

              {notice && (
                <div
                  role="status"
                  className="flex items-start gap-3 rounded-xl border border-[#E5D7AC] bg-[#FFF9E9] p-4 text-sm leading-6 text-[#725D24]"
                >
                  <AlertCircle size={18} className="mt-0.5 shrink-0" />
                  <p>{notice}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#24834B] px-6 text-[15px] font-extrabold text-white shadow-[0_12px_26px_rgba(36,131,75,0.2)] transition-all hover:-translate-y-0.5 hover:bg-[#1D6F3E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24834B]"
              >
                {submitting
                  ? "Please wait..."
                  : isSignUp
                    ? role === "user"
                      ? otpRequested
                        ? "Verify code & create account"
                        : "Send verification code"
                      : "Verify access key & continue"
                    : `Sign in to ${config.label.toLowerCase()} space`}
              </button>
            </form>

            {!isSignUp && (
              <div className="mt-4 rounded-xl border border-[#CEE2D3] bg-[#F0F7F1] p-4 text-sm text-[#34453A]">
                <p className="font-extrabold text-[#24834B]">Demo credentials</p>
                <div className="mt-2 space-y-1">
                  <p>
                    <span className="font-semibold">Email:</span>{" "}
                    <code className="rounded bg-[#DFF0E3] px-1.5 py-0.5 text-xs font-bold">
                      {role === "ngo"
                        ? "demo.ngo@example.com"
                        : role === "admin"
                          ? "demo.staff@example.com"
                          : "demo.user@example.com"}
                    </code>
                  </p>
                  <p>
                    <span className="font-semibold">Password:</span>{" "}
                    <code className="rounded bg-[#DFF0E3] px-1.5 py-0.5 text-xs font-bold">GiveForwardDemo2026!</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const emailInput = document.getElementById("email") as HTMLInputElement | null
                    const passInput = document.getElementById("password") as HTMLInputElement | null
                    const demoEmail = role === "ngo" ? "demo.ngo@example.com" : role === "admin" ? "demo.staff@example.com" : "demo.user@example.com"
                    if (emailInput) {
                      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(emailInput, demoEmail)
                      emailInput.dispatchEvent(new Event("input", { bubbles: true }))
                    }
                    if (passInput) {
                      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(passInput, "GiveForwardDemo2026!")
                      passInput.dispatchEvent(new Event("input", { bubbles: true }))
                    }
                  }}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#24834B] px-4 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#1D6F3E]"
                >
                  Fill demo credentials
                </button>
              </div>
            )}

            <div className="mt-7 rounded-xl border border-[#E1E8E3] bg-[#F7FAF7] p-4">
              <p className="flex gap-2.5 text-xs leading-5 text-[#65756A]">
                <ShieldCheck
                  size={17}
                  className="mt-0.5 shrink-0 text-[#24834B]"
                />
                {role === "admin"
                  ? "Staff, reviewer and logistics accounts require a company-issued, single-use access key. Open public staff registration is not permitted."
                  : role === "ngo"
                    ? "NGO activation requires both a company-issued access key and organisation verification before access is granted."
                    : "User registration uses one-time-code verification. It cannot create NGO, reviewer, logistics or administrator privileges."}
              </p>
            </div>
          </div>

          <p className="text-center text-xs text-[#8A978E]">
            Need an organisation access key? Contact your Give U Forward
            coordinator.
          </p>
        </section>
      </div>
    </main>
  )
}
