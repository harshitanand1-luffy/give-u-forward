import { useCallback, useEffect, useMemo, useState } from "react"
import type { FormEvent, ReactNode } from "react"
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  Clock3,
  HeartHandshake,
  LogOut,
  MapPin,
  PackageCheck,
  PackagePlus,
  RefreshCw,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react"
import { Link, Navigate, useNavigate } from "react-router"
import Brand from "../components/Brand"
import {
  acceptDonation,
  createDonation,
  decideNgoApplication,
  fetchDonationImage,
  getCurrentUser,
  listDonations,
  listNgoApplications,
  reviewDonation,
  updatePickup,
  type AuthResult,
  type Donation,
  type DonationStatus,
  type NgoApplication,
} from "../lib/api"

const roleDetails = {
  user: {
    label: "Donor workspace",
    title: "Make a useful thing matter.",
    description:
      "Share an item, request a pickup, and follow it from staff review to delivery.",
  },
  ngo: {
    label: "NGO partner workspace",
    title: "Find support for your community.",
    description:
      "Browse staff-reviewed donations, accept what fits, and coordinate collection.",
  },
  admin: {
    label: "Staff review workspace",
    title: "Every handoff starts with a careful review.",
    description:
      "Review submitted items before they are shared with the verified NGO network.",
  },
} satisfies Record<AuthResult["user"]["role"], {
  label: string
  title: string
  description: string
}>

const statusLabels: Record<DonationStatus, string> = {
  pending_review: "Awaiting review",
  available: "Available to NGOs",
  accepted: "Pickup scheduled",
  picked_up: "Picked up",
  delivered: "Delivered",
  rejected: "Not approved",
}

const statusStyles: Record<DonationStatus, string> = {
  pending_review: "bg-[#FFF6DF] text-[#8A6819]",
  available: "bg-[#E4F2E8] text-[#24834B]",
  accepted: "bg-[#E9EFFB] text-[#405F9B]",
  picked_up: "bg-[#E9EFFB] text-[#405F9B]",
  delivered: "bg-[#E4F2E8] text-[#24834B]",
  rejected: "bg-[#FDEBE8] text-[#A34E40]",
}

const reviewChecks = [
  ["description_clear", "Description clearly matches the item"],
  ["condition_acceptable", "Condition is acceptable for donation"],
  ["safe_to_distribute", "Item is clean and safe to distribute"],
  ["photos_match", "Uploaded photos match the item and description"],
] as const

function nextPickupDate() {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

function formatDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date)
}

function Dashboard() {
  const navigate = useNavigate()
  const token = localStorage.getItem("guf_access_token")
  const [user, setUser] = useState<AuthResult["user"] | null>(null)
  const [donations, setDonations] = useState<Donation[]>([])
  const [ngoApplications, setNgoApplications] = useState<NgoApplication[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [showForm, setShowForm] = useState(false)

  const refreshDonations = useCallback(async () => {
    if (!token) return
    const result = await listDonations(token)
    setDonations(result.donations)
  }, [token])

  const refreshNgoApplications = useCallback(async () => {
    if (!token) return
    const result = await listNgoApplications(token)
    setNgoApplications(result.applications)
  }, [token])

  const refreshWorkspace = useCallback(
    async (account: AuthResult["user"]) => {
      if (account.role === "admin") {
        const [donationResult, applicationResult] = await Promise.all([
          listDonations(token!),
          listNgoApplications(token!),
        ])
        setDonations(donationResult.donations)
        setNgoApplications(applicationResult.applications)
      } else {
        const donationResult = await listDonations(token!)
        setDonations(donationResult.donations)
        setNgoApplications([])
      }
    },
    [token],
  )

  useEffect(() => {
    if (!token) return
    let active = true
    getCurrentUser(token)
      .then(async (account) => {
        if (!active) return
        setUser(account)
        if (account.role === "admin") {
          const [result, applications] = await Promise.all([
            listDonations(token),
            listNgoApplications(token),
          ])
          if (!active) return
          setDonations(result.donations)
          setNgoApplications(applications.applications)
        } else {
          const result = await listDonations(token)
          if (!active) return
          setDonations(result.donations)
          setNgoApplications([])
        }
      })
      .catch((requestError: unknown) => {
        if (!active) return
        localStorage.removeItem("guf_access_token")
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Your session could not be verified",
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const summary = useMemo(
    () => ({
      total: donations.length,
      pending: donations.filter((item) => item.status === "pending_review")
        .length,
      available: donations.filter((item) => item.status === "available").length,
      delivered: donations.filter((item) => item.status === "delivered").length,
    }),
    [donations],
  )

  if (!token) return <Navigate to="/" replace />

  function signOut() {
    localStorage.removeItem("guf_access_token")
    navigate("/", { replace: true })
  }

  async function runAction(action: () => Promise<unknown>, success: string) {
    setSubmitting(true)
    setError("")
    setNotice("")
    try {
      await action()
      if (user) await refreshWorkspace(user)
      setNotice(success)
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "The request could not be completed",
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function decideNgo(userId: number, status: "active" | "rejected") {
    if (!token) return
    setSubmitting(true)
    setError("")
    setNotice("")
    try {
      await decideNgoApplication(token, userId, status)
      await refreshNgoApplications()
      setNotice(
        status === "active"
          ? "NGO application approved. They can now sign in."
          : "NGO application rejected.",
      )
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "The request could not be completed",
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function submitDonation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) return
    const form = event.currentTarget
    const data = new FormData(form)
    setSubmitting(true)
    setError("")
    setNotice("")
    try {
      const selectedImages = data
        .getAll("images")
        .filter((entry) => entry instanceof File)
      if (selectedImages.length < 1 || selectedImages.length > 5) {
        throw new Error("Please attach between 1 and 5 item photos.")
      }
      if (
        selectedImages.some(
          (entry) =>
            entry.size > 5 * 1024 * 1024 ||
            !["image/jpeg", "image/png", "image/webp"].includes(entry.type),
        )
      ) {
        throw new Error(
          "Photos must be JPEG, PNG, or WebP files under 5 MB each.",
        )
      }
      await createDonation(token, data)
      await refreshDonations()
      setNotice(
        "Your item and pickup request have been sent to staff for review.",
      )
      setShowForm(false)
      form.reset()
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not submit the donation",
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#F7FAF7] text-[#526259]">
        <p role="status">Opening your workspace...</p>
      </main>
    )
  }

  if (error && !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#F7FAF7] px-5">
        <div className="max-w-lg rounded-2xl border border-[#E5D7AC] bg-white p-7">
          <h1 className="text-xl font-extrabold">
            Could not open your account
          </h1>
          <p className="mt-2 text-[#65756A]">{error}</p>
          <Link to="/" className="mt-5 inline-flex font-bold text-[#24834B]">
            Back to home
          </Link>
        </div>
      </main>
    )
  }

  if (!user) return <Navigate to="/" replace />
  const details = roleDetails[user.role]

  return (
    <main className="min-h-screen bg-[#F7FAF7] px-4 py-4 text-[#17251C] sm:px-7 sm:py-6">
      <div className="mx-auto max-w-[1120px]">
        <header className="flex items-center justify-between border-b border-[#DDE7DF] pb-5">
          <Brand />
          <div className="flex items-center gap-2 sm:gap-4">
            <span className="hidden text-right sm:block">
              <span className="block text-sm font-extrabold">{user.name}</span>
              <span className="block text-xs text-[#65756A]">
                {details.label}
              </span>
            </span>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#D8E2DA] bg-white px-4 text-sm font-bold text-[#526259] transition hover:border-[#24834B] hover:text-[#24834B]"
            >
              <LogOut size={16} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <section className="py-9 sm:py-12">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <Link
                to="/"
                className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-[#65756A] hover:text-[#24834B]"
              >
                <ArrowLeft size={16} />
                Back to home
              </Link>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#24834B]">
                {details.label}
              </p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.05em] sm:text-5xl">
                {details.title}
              </h1>
              <p className="mt-3 max-w-2xl leading-7 text-[#65756A]">
                {details.description}
              </p>
            </div>
            {user.role === "user" && (
              <button
                type="button"
                onClick={() => setShowForm((value) => !value)}
                className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#24834B] px-5 font-extrabold text-white shadow-[0_12px_26px_rgba(36,131,75,0.2)] transition hover:bg-[#1D6F3E]"
              >
                <PackagePlus size={18} />
                {showForm ? "Close request form" : "Donate an item"}
              </button>
            )}
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SummaryCard
              label="Items in view"
              value={summary.total}
              icon={<HeartHandshake size={18} />}
            />
            <SummaryCard
              label="Awaiting review"
              value={summary.pending}
              icon={<Clock3 size={18} />}
            />
            <SummaryCard
              label="Available to NGOs"
              value={summary.available}
              icon={<PackageCheck size={18} />}
            />
            <SummaryCard
              label="Delivered"
              value={summary.delivered}
              icon={<Check size={18} />}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-[#E8C9C1] bg-[#FDEBE8] p-4 text-sm text-[#8D4438]"
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="mt-6 rounded-xl border border-[#CEE2D3] bg-[#F0F7F1] p-4 text-sm font-semibold text-[#24683E]"
            >
              {notice}
            </div>
          )}

          {showForm && user.role === "user" && (
            <form
              onSubmit={submitDonation}
              className="mt-8 rounded-[24px] border border-[#DDE7DF] bg-white p-5 shadow-sm sm:p-8"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#E4F2E8] text-[#24834B]">
                  <PackagePlus size={21} />
                </span>
                <div>
                  <h2 className="text-xl font-extrabold">
                    Create a donation & pickup request
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-[#65756A]">
                    Staff will review the item before it appears to NGOs. Your
                    pickup request is tracked with it.
                  </p>
                </div>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <FormField label="Item name">
                  <input
                    name="title"
                    required
                    minLength={3}
                    maxLength={120}
                    placeholder="e.g. Warm winter jackets"
                    className={fieldClass}
                  />
                </FormField>
                <FormField label="Category">
                  <select name="category" required className={fieldClass}>
                    <option value="">Choose a category</option>
                    <option>Clothing</option>
                    <option>Education</option>
                    <option>Household</option>
                    <option>Food</option>
                    <option>Medical</option>
                    <option>Other</option>
                  </select>
                </FormField>
                <FormField label="Condition">
                  <select name="item_condition" required className={fieldClass}>
                    <option value="new">New</option>
                    <option value="good">Good — ready to use</option>
                    <option value="fair">Fair — usable</option>
                  </select>
                </FormField>
                <FormField label="Quantity">
                  <input
                    name="quantity"
                    type="number"
                    required
                    min={1}
                    max={500}
                    defaultValue={1}
                    className={fieldClass}
                  />
                </FormField>
                <FormField label="Pickup address" className="sm:col-span-2">
                  <textarea
                    name="pickup_address"
                    required
                    minLength={8}
                    maxLength={400}
                    rows={2}
                    placeholder="Street address, area, city and any pickup instructions"
                    className={`${fieldClass} py-3`}
                  />
                </FormField>
                <FormField label="Preferred pickup date">
                  <input
                    name="pickup_date"
                    type="date"
                    required
                    min={nextPickupDate()}
                    defaultValue={nextPickupDate()}
                    className={fieldClass}
                  />
                </FormField>
                <FormField label="Item details">
                  <textarea
                    name="description"
                    required
                    minLength={10}
                    maxLength={1500}
                    rows={2}
                    placeholder="Describe sizes, contents, or anything reviewers should know"
                    className={`${fieldClass} py-3`}
                  />
                </FormField>
                <FormField
                  label="Item photos (required, up to 5)"
                  className="sm:col-span-2"
                >
                  <input
                    name="images"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    required
                    className={`${fieldClass} h-auto py-3 file:mr-3 file:rounded-lg file:border-0 file:bg-[#E4F2E8] file:px-3 file:py-2 file:text-sm file:font-bold file:text-[#24834B]`}
                  />
                  <span className="mt-2 block text-xs text-[#65756A]">
                    Upload clear photos of the actual item. JPEG, PNG, or WebP;
                    maximum 5 MB per photo.
                  </span>
                </FormField>
              </div>
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-12 rounded-xl border border-[#D8E2DA] px-5 font-bold text-[#526259]"
                >
                  Cancel
                </button>
                <button
                  disabled={submitting}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#24834B] px-5 font-extrabold text-white disabled:opacity-60"
                >
                  <Truck size={17} />
                  {submitting ? "Sending request..." : "Send item for review"}
                </button>
              </div>
            </form>
          )}

          {user.role === "admin" && (
            <section className="mt-10 rounded-[24px] border border-[#DDE7DF] bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#24834B]">
                    Partner access
                  </p>
                  <h2 className="mt-2 text-2xl font-extrabold tracking-[-0.035em]">
                    Pending NGO applications
                  </h2>
                  <p className="mt-1 text-sm text-[#65756A]">
                    Review organisations that activated an invite key and approve
                    them before they can sign in.
                  </p>
                </div>
                <span className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#EDF5EF] px-4 text-sm font-extrabold text-[#24834B]">
                  <Building2 size={16} />
                  {ngoApplications.length} pending
                </span>
              </div>

              <div className="mt-5 space-y-3">
                {ngoApplications.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#C7D6CA] bg-[#FAFCFA] p-6 text-sm text-[#65756A]">
                    No pending NGO applications right now.
                  </div>
                ) : (
                  ngoApplications.map((application) => (
                    <article
                      key={application.id}
                      className="rounded-2xl border border-[#E4ECE6] bg-[#FAFCFA] p-4 sm:p-5"
                    >
                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                        <div className="min-w-0">
                          <h3 className="text-lg font-extrabold text-[#17251C]">
                            {application.name}
                          </h3>
                          <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm text-[#526259] sm:grid-cols-2">
                            <div>
                              <dt className="inline font-semibold text-[#65756A]">
                                Email:{" "}
                              </dt>
                              <dd className="inline break-all">
                                {application.email ?? "—"}
                              </dd>
                            </div>
                            <div>
                              <dt className="inline font-semibold text-[#65756A]">
                                Registration no.:{" "}
                              </dt>
                              <dd className="inline">
                                {application.registration_number ?? "—"}
                              </dd>
                            </div>
                            <div className="sm:col-span-2">
                              <dt className="inline font-semibold text-[#65756A]">
                                Applied:{" "}
                              </dt>
                              <dd className="inline">
                                {new Date(
                                  `${application.created_at.replace(" ", "T")}Z`,
                                ).toLocaleString("en-IN", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}
                              </dd>
                            </div>
                          </dl>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              void decideNgo(application.id, "active")
                            }
                            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#24834B] px-4 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <Check size={16} /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              void decideNgo(application.id, "rejected")
                            }
                            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#E8C9C1] px-4 text-sm font-extrabold text-[#9A4A3E] disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <X size={16} /> Reject
                          </button>
                        </div>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          )}

          <div className="mt-10 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold tracking-[-0.035em]">
                {user.role === "user"
                  ? "Your donation requests"
                  : user.role === "admin"
                    ? "Donation review queue"
                    : "Donation board"}
              </h2>
              <p className="mt-1 text-sm text-[#65756A]">
                {user.role === "user"
                  ? "Follow every item through review, pickup, and delivery."
                  : user.role === "admin"
                    ? "Approve safe, useful items before NGOs can view them."
                    : "Only staff-approved items are listed for partner acceptance."}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void runAction(refreshDonations, "Workspace refreshed.")
              }
              disabled={submitting}
              aria-label="Refresh workspace"
              className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#D8E2DA] bg-white text-[#526259] hover:text-[#24834B]"
            >
              <RefreshCw size={17} />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            {donations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#C7D6CA] bg-white p-8 text-center">
                <PackageCheck className="mx-auto text-[#24834B]" size={28} />
                <p className="mt-3 font-extrabold">Nothing here yet</p>
                <p className="mt-1 text-sm text-[#65756A]">
                  {user.role === "user"
                    ? "Create your first donation and pickup request to get started."
                    : user.role === "ngo"
                      ? "Approved donations will appear here for your organisation."
                      : "New donor submissions will appear here for review."}
                </p>
              </div>
            ) : (
              donations.map((donation) => (
                <DonationCard
                  key={donation.id}
                  donation={donation}
                  token={token}
                >
                  {user.role === "admin" &&
                    donation.status === "pending_review" && (
                      <ReviewControls
                        disabled={submitting}
                        hasPhotos={donation.images.length > 0}
                        onReview={(decision, checklist, note) =>
                          void runAction(
                            () =>
                              reviewDonation(
                                token,
                                donation.id,
                                decision,
                                checklist,
                                note,
                              ),
                            decision === "approve"
                              ? `${donation.title} approved and shared with NGOs.`
                              : `${donation.title} marked not approved.`,
                          )
                        }
                      />
                    )}
                  {user.role === "ngo" && donation.status === "available" && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        void runAction(
                          () => acceptDonation(token, donation.id),
                          `${donation.title} accepted. Pickup is scheduled for ${formatDate(donation.pickup?.preferred_date ?? "")}.`,
                        )
                      }
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#24834B] px-4 text-sm font-extrabold text-white disabled:opacity-60"
                    >
                      <HeartHandshake size={16} /> Accept & schedule pickup
                    </button>
                  )}
                  {user.role === "ngo" && donation.status === "accepted" && (
                    <PickupAction
                      label="Mark item picked up"
                      icon={<Truck size={16} />}
                      disabled={submitting}
                      onClick={() =>
                        void runAction(
                          () => updatePickup(token, donation.id, "picked_up"),
                          `${donation.title} marked as picked up.`,
                        )
                      }
                    />
                  )}
                  {user.role === "ngo" && donation.status === "picked_up" && (
                    <PickupAction
                      label="Mark delivered"
                      icon={<Check size={16} />}
                      disabled={submitting}
                      onClick={() =>
                        void runAction(
                          () => updatePickup(token, donation.id, "delivered"),
                          `${donation.title} marked as delivered.`,
                        )
                      }
                    />
                  )}
                </DonationCard>
              ))
            )}
          </div>
        </section>
      </div>
    </main>
  )
}

const fieldClass =
  "min-h-12 w-full rounded-xl border border-[#D8E2DA] bg-[#FAFCFA] px-4 text-sm outline-none transition placeholder:text-[#A0AAA3] focus:border-[#24834B] focus:bg-white focus:ring-4 focus:ring-[#24834B]/10"

function FormField({
  label,
  className = "",
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-2 block text-sm font-extrabold text-[#34453A]">
        {label}
      </span>
      {children}
    </label>
  )
}

function SummaryCard({
  label,
  value,
  icon,
}: {
  label: string
  value: number
  icon: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-[#DDE7DF] bg-white p-4 sm:p-5">
      <span className="flex items-center justify-between text-[#24834B]">
        {icon}
        <span className="text-2xl font-extrabold text-[#17251C]">{value}</span>
      </span>
      <p className="mt-3 text-xs font-bold leading-5 text-[#65756A] sm:text-sm">
        {label}
      </p>
    </div>
  )
}

function DonationCard({
  donation,
  token,
  children,
}: {
  donation: Donation
  token: string
  children?: ReactNode
}) {
  return (
    <article className="rounded-[22px] border border-[#DDE7DF] bg-white p-5 shadow-[0_8px_30px_rgba(23,37,28,0.035)] sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-extrabold">{donation.title}</h3>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${statusStyles[donation.status]}`}
            >
              {statusLabels[donation.status]}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#65756A]">
            {donation.category} · {donation.quantity} item
            {donation.quantity === 1 ? "" : "s"} · {donation.item_condition}{" "}
            condition
          </p>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[#526259]">
            {donation.description}
          </p>
          {donation.images.length > 0 ? (
            <DonationPhotos
              token={token}
              donationId={donation.id}
              images={donation.images}
            />
          ) : (
            <p className="mt-3 text-xs font-semibold text-[#8A6A32]">
              No item photos attached to this sample request.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#65756A]">
            <span>Donated by {donation.donor.name}</span>
            {donation.ngo && <span>Accepted by {donation.ngo.name}</span>}
            {donation.pickup && (
              <span className="inline-flex items-center gap-1">
                <CalendarDays size={13} /> Pickup{" "}
                {formatDate(donation.pickup.preferred_date)}
              </span>
            )}
          </div>
          {donation.pickup && (
            <p className="mt-2 inline-flex items-start gap-1.5 text-xs text-[#65756A]">
              <MapPin size={14} className="mt-0.5 shrink-0" />
              {donation.pickup.address}
            </p>
          )}
          {donation.review_note && (
            <p className="mt-3 rounded-lg bg-[#F7FAF7] p-3 text-xs text-[#526259]">
              Staff note: {donation.review_note}
            </p>
          )}
          {donation.review_checklist && (
            <div className="mt-3 flex flex-wrap gap-2">
              {reviewChecks.map(([key, label]) => (
                <span
                  key={key}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    donation.review_checklist?.[key]
                      ? "bg-[#E4F2E8] text-[#24834B]"
                      : "bg-[#FDEBE8] text-[#A34E40]"
                  }`}
                >
                  {donation.review_checklist?.[key] ? (
                    <Check size={12} />
                  ) : (
                    <X size={12} />
                  )}
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>
        <span className="shrink-0 text-xs text-[#8A978E]">
          Request #{String(donation.id).padStart(4, "0")}
        </span>
      </div>

      <ol className="mt-5 grid gap-3 border-t border-[#E7EEE8] pt-4 sm:grid-cols-2 lg:grid-cols-4">
        {donation.events.map((event) => (
          <li
            key={event.id}
            className="flex gap-2 text-xs leading-5 text-[#65756A]"
          >
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#E4F2E8] text-[#24834B]">
              <Check size={12} />
            </span>
            <span>
              <span className="block font-bold text-[#34453A]">
                {event.message}
              </span>
              <span>
                {event.actor_name ? `${event.actor_name} · ` : ""}
                {new Date(
                  `${event.created_at.replace(" ", "T")}Z`,
                ).toLocaleString("en-IN", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {children && (
        <div className="mt-5 border-t border-[#E7EEE8] pt-4">{children}</div>
      )}
    </article>
  )
}

function DonationPhotos({
  token,
  donationId,
  images,
}: {
  token: string
  donationId: number
  images: Donation["images"]
}) {
  const [urls, setUrls] = useState<Record<number, string>>({})
  const [loadError, setLoadError] = useState("")

  useEffect(() => {
    let active = true
    let failed = false
    const objectUrls: string[] = []
    setUrls({})
    setLoadError("")
    Promise.all(
      images.map(async (image) => {
        const url = await fetchDonationImage(token, donationId, image.id)
        if (!active || failed) URL.revokeObjectURL(url)
        else objectUrls.push(url)
        return [image.id, url] as const
      }),
    )
      .then((loaded) => {
        if (active) setUrls(Object.fromEntries(loaded))
      })
      .catch((error: unknown) => {
        if (active) {
          failed = true
          objectUrls.forEach((url) => URL.revokeObjectURL(url))
          objectUrls.length = 0
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load item photos",
          )
        }
      })
    return () => {
      active = false
      objectUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [donationId, images, token])

  return (
    <div className="mt-4">
      <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-[#65756A]">
        Submitted item photos
      </p>
      <div className="flex flex-wrap gap-2">
        {images.map((image) =>
          urls[image.id] ? (
            <a
              key={image.id}
              href={urls[image.id]}
              target="_blank"
              rel="noreferrer"
              aria-label={`View ${image.original_name}`}
              className="block overflow-hidden rounded-xl border border-[#DDE7DF] focus-visible:outline-2 focus-visible:outline-[#24834B]"
            >
              <img
                src={urls[image.id]}
                alt={image.original_name}
                className="size-24 object-cover sm:size-28"
              />
            </a>
          ) : (
            <span
              key={image.id}
              className="grid size-24 place-items-center rounded-xl bg-[#F0F5F1] text-xs text-[#65756A] sm:size-28"
            >
              Loading photo
            </span>
          ),
        )}
      </div>
      {loadError && (
        <p role="alert" className="mt-2 text-xs text-[#9A4A3E]">
          {loadError}
        </p>
      )}
    </div>
  )
}

function ReviewControls({
  disabled,
  hasPhotos,
  onReview,
}: {
  disabled: boolean
  hasPhotos: boolean
  onReview: (
    decision: "approve" | "reject",
    checklist: Record<string, boolean>,
    note: string,
  ) => void
}) {
  const [checks, setChecks] = useState<Record<string, boolean>>({
    description_clear: false,
    condition_acceptable: false,
    safe_to_distribute: false,
    photos_match: false,
  })
  const [note, setNote] = useState("")
  const canApprove =
    hasPhotos && reviewChecks.every(([key]) => checks[key] === true)

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-extrabold">Human review checklist</h4>
        <p className="mt-1 text-xs text-[#65756A]">
          Inspect the item photos and details. Approval is enabled only after
          all checks pass.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {reviewChecks.map(([key, label]) => (
          <label
            key={key}
            className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm ${
              key === "photos_match" && !hasPhotos
                ? "bg-[#FFF6DF] text-[#8A6819]"
                : "bg-[#F7FAF7] text-[#526259]"
            }`}
          >
            <input
              type="checkbox"
              checked={checks[key] ?? false}
              disabled={disabled || (key === "photos_match" && !hasPhotos)}
              onChange={(event) =>
                setChecks((current) => ({
                  ...current,
                  [key]: event.target.checked,
                }))
              }
              className="size-4 accent-[#24834B]"
            />
            {key === "photos_match" && !hasPhotos
              ? "Photos are required before approval"
              : label}
          </label>
        ))}
      </div>
      <label className="block">
        <span className="mb-2 block text-xs font-extrabold text-[#526259]">
          Staff note (required for rejection)
        </span>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          rows={2}
          placeholder="Add a review note or rejection reason"
          className={`${fieldClass} py-3`}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || !canApprove}
          onClick={() => onReview("approve", checks, note)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#24834B] px-4 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Check size={16} /> Approve item
        </button>
        <button
          type="button"
          disabled={disabled || !note.trim()}
          onClick={() => onReview("reject", checks, note)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#E8C9C1] px-4 text-sm font-extrabold text-[#9A4A3E] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <X size={16} /> Reject with reason
        </button>
      </div>
    </div>
  )
}

function PickupAction({
  label,
  icon,
  disabled,
  onClick,
}: {
  label: string
  icon: ReactNode
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#24834B] px-4 text-sm font-extrabold text-white disabled:opacity-60"
    >
      {icon}
      {label}
    </button>
  )
}

export default Dashboard
