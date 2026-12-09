const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000"

export type AccountRole = "user" | "ngo" | "admin"

export type AuthResult = {
  access_token: string
  token_type: "bearer"
  user: {
    id: number
    role: AccountRole
    name: string
    email: string | null
    phone: string | null
    status: "active" | "pending" | "rejected"
  }
}

export type DonationStatus = "pending_review" | "available" | "accepted" | "picked_up" | "delivered" | "rejected"

type DonationActor = {
  id: number
  name: string
}

export type Donation = {
  id: number
  title: string
  category: string
  description: string
  item_condition: "new" | "good" | "fair"
  quantity: number
  status: DonationStatus
  review_note: string | null
  review_checklist: Record<string, boolean> | null
  created_at: string
  images: {
    id: number
    original_name: string
    content_type: string
    size_bytes: number
    uploaded_at: string
  }[]
  donor: DonationActor
  ngo: DonationActor | null
  pickup: {
    status: "requested" | "scheduled" | "picked_up" | "delivered"
    preferred_date: string
    address: string
  } | null
  events: {
    id: number
    event_type: string
    message: string
    created_at: string
    actor_name: string | null
  }[]
}

export type NgoApplication = {
  id: number
  role: "ngo"
  name: string
  email: string | null
  registration_number: string | null
  created_at: string
}

type SignupCodeResponse = {
  message: string
  delivery: "email" | "development"
}

type InviteRegistrationResponse = {
  user: AuthResult["user"]
  message: string
}

async function request<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const result: unknown = await response.json()
  if (!response.ok) {
    const detail =
      typeof result === "object" &&
      result !== null &&
      "detail" in result &&
      typeof result.detail === "string"
        ? result.detail
        : "The server could not complete the request"
    throw new Error(detail)
  }
  return result as T
}

export function requestSignupCode(identifier: string) {
  return request<SignupCodeResponse>("/api/auth/otp", { identifier })
}

export function verifySignupCode(input: {
  identifier: string
  code: string
  name: string
  password: string
}) {
  return request<AuthResult>("/api/auth/otp/verify", input)
}

export function registerWithInvite(
  role: Exclude<AccountRole, "user">,
  input: {
    name: string
    email: string
    registration_number?: string
    access_key: string
    password: string
  },
) {
  return request<InviteRegistrationResponse>(`/api/auth/invite/${role}`, input)
}

export function signIn(input: {
  role: AccountRole
  identifier: string
  password: string
}) {
  return request<AuthResult>("/api/auth/signin", input)
}

async function authenticatedRequest<T>(
  path: string,
  token: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const result: unknown = await response.json()
  if (!response.ok) {
    const detail =
      typeof result === "object" &&
      result !== null &&
      "detail" in result &&
      typeof result.detail === "string"
        ? result.detail
        : "The server could not complete the request"
    throw new Error(detail)
  }
  return result as T
}

export function listDonations(token: string) {
  return authenticatedRequest<{ donations: Donation[] }>(
    "/api/donations",
    token,
    "GET",
  )
}

export function createDonation(token: string, input: FormData) {
  return fetch(`${API_BASE_URL}/api/donations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: input,
  }).then(async (response) => {
    const result: unknown = await response.json()
    if (!response.ok) {
      const detail =
        typeof result === "object" &&
        result !== null &&
        "detail" in result &&
        typeof result.detail === "string"
          ? result.detail
          : "The server could not complete the request"
      throw new Error(detail)
    }
    return result as { donation: Donation }
  })
}

export function reviewDonation(
  token: string,
  donationId: number,
  decision: "approve" | "reject",
  checklist: Record<string, boolean>,
  note = "",
) {
  return authenticatedRequest<{ donation: Donation }>(
    `/api/donations/${donationId}/review`,
    token,
    "POST",
    { decision, note, checklist },
  )
}

export function acceptDonation(token: string, donationId: number) {
  return authenticatedRequest<{ donation: Donation }>(
    `/api/donations/${donationId}/accept`,
    token,
    "POST",
  )
}

export function updatePickup(
  token: string,
  donationId: number,
  status: "picked_up" | "delivered",
) {
  return authenticatedRequest<{ donation: Donation }>(
    `/api/donations/${donationId}/pickup`,
    token,
    "POST",
    { status },
  )
}

export async function fetchDonationImage(
  token: string,
  donationId: number,
  imageId: number,
): Promise<string> {
  const response = await fetch(
    `${API_BASE_URL}/api/donations/${donationId}/images/${imageId}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!response.ok) {
    throw new Error(
      response.status === 403
        ? "You are not allowed to view this photo"
        : "Could not load this photo",
    )
  }
  return URL.createObjectURL(await response.blob())
}

export function listNgoApplications(token: string) {
  return authenticatedRequest<{ applications: NgoApplication[] }>(
    "/api/admin/ngo-applications",
    token,
    "GET",
  )
}

export function decideNgoApplication(
  token: string,
  userId: number,
  status: "active" | "rejected",
) {
  return authenticatedRequest<{ user: AuthResult["user"] }>(
    `/api/admin/ngo-applications/${userId}/decision`,
    token,
    "POST",
    { status },
  )
}

export async function getCurrentUser(
  token: string,
): Promise<AuthResult["user"]> {
  const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result: unknown = await response.json()
  if (!response.ok) {
    const detail =
      typeof result === "object" &&
      result !== null &&
      "detail" in result &&
      typeof result.detail === "string"
        ? result.detail
        : "Your session could not be verified"
    throw new Error(detail)
  }
  if (
    typeof result !== "object" ||
    result === null ||
    !("user" in result) ||
    typeof result.user !== "object" ||
    result.user === null
  ) {
    throw new Error("The server returned an invalid account")
  }
  return result.user as AuthResult["user"]
}
