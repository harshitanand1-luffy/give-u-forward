import { useEffect } from "react"
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  ChevronRight,
  CircleCheck,
  HeartHandshake,
  LockKeyhole,
  MapPin,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
} from "lucide-react"
import { Link } from "react-router"
import Brand from "../components/Brand"

const loginOptions = [
  {
    role: "user",
    icon: UserRound,
    eyebrow: "For individuals",
    title: "User account",
    description:
      "Donate useful items, follow every handoff and see the difference you make.",
    note: "Sign up with OTP",
    accent: "bg-[#E4F2E8] text-[#24834B]",
  },
  {
    role: "ngo",
    icon: Building2,
    eyebrow: "For verified partners",
    title: "NGO account",
    description:
      "Review available donations, accept items and coordinate beneficiary delivery.",
    note: "Access key required to sign up",
    accent: "bg-[#F5EEDB] text-[#9A7120]",
  },
  {
    role: "admin",
    icon: ShieldCheck,
    eyebrow: "For platform staff",
    title: "Staff account",
    description:
      "Human-review product checks, manage operations and oversee safe fulfilment.",
    note: "Company access key required",
    accent: "bg-[#E8ECF5] text-[#495D8C]",
  },
]

const workflow = [
  {
    number: "01",
    icon: HeartHandshake,
    title: "Share what you can",
    copy: "List useful items with clear photos and details.",
  },
  {
    number: "02",
    icon: ScanSearch,
    title: "Staff review",
    copy: "Reviewers inspect item photos, condition and safety checklist.",
  },
  {
    number: "03",
    icon: BadgeCheck,
    title: "People make the call",
    copy: "Staff review and NGO acceptance stay separate and human-led.",
  },
  {
    number: "04",
    icon: UsersRound,
    title: "Delivered with care",
    copy: "Approved items move to the people who need them.",
  },
]

const deliveredExamples = [
  {
    title: "A donated pair of shoes",
    category: "Community aid · Afghanistan",
    description:
      "A volunteer helps fit donated shoes during a community aid visit.",
    image: "/images/community-shoe-donation.jpg",
    alt: "Volunteer fitting a donated shoe during a community aid visit",
    source:
      "https://commons.wikimedia.org/wiki/File:Flickr_-_DVIDSHUB_-_Simple_American_Donations_Add_Sole_to_Airmen%27s_Afghan_Mission.jpg",
    credit: "DVIDSHUB · CC BY 2.0",
    license: "https://creativecommons.org/licenses/by/2.0/",
    imagePosition: "object-[center_78%]",
  },
  {
    title: "School supplies packed for donation",
    category: "Education · United States",
    description:
      "Volunteers organize and pack donated school supplies into backpacks.",
    image: "/images/school-supplies-donation.jpg",
    alt: "Volunteer packing school supplies into a backpack",
    source:
      "https://commons.wikimedia.org/wiki/File:Airman%E2%80%99s_Attic_donates_school_supplies_(6778419).jpg",
    credit: "U.S. Space Force · Public domain",
    license: null,
    imagePosition: "object-center",
  },
  {
    title: "Food packed for a food bank",
    category: "Food · North Carolina",
    description:
      "A food donation box is marked and prepared for delivery to a food bank.",
    image: "/images/food-bank-donation.jpg",
    alt: "Food donation box being marked for delivery to a food bank",
    source:
      "https://commons.wikimedia.org/wiki/File:Cherry_Point_Commissary_donates_more_than_30,000_lbs._to_food_bank_140702-M-SR938-031.jpg",
    credit:
      "Lance Cpl. Grace L. Waladkewics · U.S. Marine Corps · Public domain",
    license: null,
    imagePosition: "object-[center_58%]",
  },
]

export default function Home() {
  useEffect(() => {
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      return
    }

    const root = document.documentElement
    const elements = document.querySelectorAll<HTMLElement>("[data-reveal]")
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible")
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.12, rootMargin: "0px 0px -5% 0px" },
    )

    root.classList.add("motion-ready")
    elements.forEach((element) => observer.observe(element))

    return () => {
      observer.disconnect()
      root.classList.remove("motion-ready")
    }
  }, [])

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F7FAF7] text-[#17251C]">
      <header className="sticky top-0 z-20 border-b border-[#DDE7DF]/80 bg-[#F7FAF7]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-[1240px] items-center justify-between px-5 sm:px-8">
          <Brand />
          <nav className="hidden items-center gap-8 text-sm font-semibold text-[#526259] md:flex">
            <a
              className="transition-colors hover:text-[#24834B]"
              href="#how-it-works"
            >
              How it works
            </a>
            <a
              className="transition-colors hover:text-[#24834B]"
              href="#access"
            >
              Sign in / Sign up
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-bold text-[#4B5E51] shadow-[0_1px_0_rgba(23,37,28,0.07)]">
              <MapPin size={14} className="text-[#24834B]" />
              Tumakuru pilot
            </span>
          </nav>
          <a
            href="#access"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#17251C] px-5 text-sm font-bold text-white transition-all hover:-translate-y-0.5 hover:bg-[#24834B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24834B] md:hidden"
          >
            Account access
            <ArrowRight size={16} />
          </a>
        </div>
      </header>

      <main>
        <section className="relative">
          <div className="pointer-events-none absolute left-[-10%] top-0 size-[420px] rounded-full bg-[#DAEDDF]/70 blur-3xl" />
          <div
            aria-hidden="true"
            className="ambient-orbit pointer-events-none absolute right-[-5rem] top-12 size-64 rounded-full border border-[#B8D5BF]/50 sm:right-[8%] sm:size-80"
          />
          <div
            aria-hidden="true"
            className="ambient-orbit ambient-orbit-slow pointer-events-none absolute right-[4%] top-28 size-44 rounded-full border border-[#D5E5D8]/80 sm:right-[16%] sm:size-60"
          />
          <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16 lg:py-24">
            <div className="relative z-10">
              <div className="hero-enter mb-7 inline-flex items-center gap-2 rounded-full border border-[#CEE2D3] bg-white/80 px-3.5 py-2 text-xs font-extrabold uppercase tracking-[0.12em] text-[#24834B] shadow-sm">
                <Sparkles size={15} aria-hidden="true" />
                Giving, made accountable
              </div>
              <h1 className="hero-enter hero-enter-delay max-w-[700px] text-[clamp(3rem,6vw,5.7rem)] font-extrabold leading-[0.95] tracking-[-0.065em] text-[#17251C]">
                Give a little.
                <span className="mt-2 block text-[#24834B]">
                  Move life forward.
                </span>
              </h1>
              <p className="hero-enter hero-enter-delay mt-7 max-w-[600px] text-lg leading-8 text-[#65756A] sm:text-xl">
                A trusted way for donors and verified NGOs to turn useful things
                into meaningful support—starting in Tumakuru.
              </p>
              <div className="hero-enter hero-enter-delay mt-9 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#access"
                  className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-[#24834B] px-7 text-[15px] font-extrabold text-white shadow-[0_14px_30px_rgba(36,131,75,0.22)] transition-all hover:-translate-y-0.5 hover:bg-[#1D6F3E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24834B]"
                >
                  Choose your account
                  <ArrowRight size={18} />
                </a>
                <a
                  href="#how-it-works"
                  className="inline-flex min-h-14 items-center justify-center gap-2 rounded-full border border-[#CFDAD1] bg-white px-7 text-[15px] font-extrabold text-[#17251C] transition-all hover:border-[#9ABAA2] hover:bg-[#F0F6F1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24834B]"
                >
                  See how it works
                </a>
              </div>
              <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold text-[#526259]">
                <span className="inline-flex items-center gap-2">
                  <CircleCheck size={17} className="text-[#24834B]" />
                  Verified NGO network
                </span>
                <span className="inline-flex items-center gap-2">
                  <CircleCheck size={17} className="text-[#24834B]" />
                  Human-led approval
                </span>
              </div>
            </div>

            <div
              data-reveal
              className="relative mx-auto flex w-full max-w-[570px] flex-col lg:max-w-none"
            >
              <div className="absolute -inset-4 rotate-2 rounded-[42px] bg-[#DFECDF]" />
              <div className="hero-image-hover relative overflow-hidden rounded-[34px] bg-[#D8E5DA] shadow-[0_30px_80px_rgba(26,67,40,0.18)]">
                <img
                  src="https://images.unsplash.com/photo-1628717341663-0007b0ee2597?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=85&w=1200"
                  alt="Community volunteers packing donation bags together"
                  className="aspect-[4/4.3] w-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#132D1E]/75 via-transparent to-transparent" />
                <div className="absolute right-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/60 bg-white/90 px-3 py-2 text-[11px] font-extrabold text-[#34453A] shadow-lg backdrop-blur sm:right-6 sm:top-6">
                  <span className="status-pulse size-2 rounded-full bg-[#24834B]" />
                  Small acts, lasting impact
                </div>
                <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8">
                  <div className="inline-flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-extrabold text-[#24834B] backdrop-blur">
                    <MapPin size={14} />
                    Tumakuru, Karnataka
                  </div>
                  <p className="mt-4 max-w-[390px] text-2xl font-extrabold leading-tight tracking-[-0.035em] text-white sm:text-3xl">
                    Good things deserve a thoughtful next chapter.
                  </p>
                </div>
              </div>
              <div className="trust-float relative z-10 mt-4 flex max-w-full items-center gap-3 self-start rounded-2xl border border-white/80 bg-white/95 p-3.5 pr-5 shadow-[0_16px_40px_rgba(23,37,28,0.14)] sm:ml-6">
                <span className="grid size-11 place-items-center rounded-xl bg-[#E4F2E8] text-[#24834B]">
                  <ShieldCheck size={22} />
                </span>
                <span>
                  <span className="block text-xs font-bold uppercase tracking-[0.1em] text-[#819087]">
                    Built on trust
                  </span>
                  <span className="mt-0.5 block text-sm font-extrabold">
                    Visible, careful handoffs
                  </span>
                </span>
              </div>
            </div>
          </div>
        </section>

        <section
          id="access"
          className="scroll-mt-20 px-5 py-20 sm:px-8 sm:py-28"
        >
          <div className="mx-auto max-w-[1240px]">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#24834B]">
                  Secure access
                </p>
                <h2 className="mt-3 text-4xl font-extrabold tracking-[-0.045em] sm:text-5xl">
                  One mission. Your own space.
                </h2>
              </div>
              <p className="max-w-[470px] text-base leading-7 text-[#65756A]">
                Sign in if you already have an account, or choose sign up to get
                started. NGO and staff activation always requires a
                company-issued access key.
              </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {loginOptions.map((option, index) => {
                const Icon = option.icon
                return (
                  <article
                    key={option.role}
                    data-reveal
                    data-reveal-delay={String(index % 4)}
                    className="group flex min-h-[360px] flex-col rounded-[26px] border border-[#DEE7E0] bg-white p-7 shadow-[0_10px_40px_rgba(23,37,28,0.045)] transition-all duration-300 hover:-translate-y-1.5 hover:border-[#B9D2BF] hover:shadow-[0_20px_55px_rgba(23,37,28,0.09)] sm:p-8"
                  >
                    <div className="flex items-start justify-between">
                      <span
                        className={`account-icon grid size-14 place-items-center rounded-2xl ${option.accent}`}
                      >
                        <Icon size={27} strokeWidth={1.8} />
                      </span>
                      <span className="rounded-full border border-[#E0E8E2] px-3 py-2 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#65756A]">
                        {option.role === "user" ? "Open access" : "Controlled"}
                      </span>
                    </div>
                    <p className="mt-8 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#8A978E]">
                      {option.eyebrow}
                    </p>
                    <h3 className="mt-2 text-[28px] font-extrabold tracking-[-0.04em]">
                      {option.title}
                    </h3>
                    <p className="mt-3 leading-7 text-[#65756A]">
                      {option.description}
                    </p>
                    <span className="flex items-center gap-2 pt-6 text-xs font-bold text-[#526259]">
                      <LockKeyhole size={14} className="text-[#24834B]" />
                      {option.note}
                    </span>
                    <div className="mt-auto grid grid-cols-2 gap-2 pt-6">
                      <Link
                        to={`/login/${option.role}`}
                        className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#CAD6CD] text-sm font-extrabold text-[#34453A] transition hover:border-[#24834B] hover:text-[#24834B] focus-visible:outline-2 focus-visible:outline-[#24834B]"
                      >
                        Sign in
                      </Link>
                      <Link
                        to={`/login/${option.role}?mode=signup`}
                        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-[#24834B] text-sm font-extrabold text-white transition hover:bg-[#1D6F3E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24834B]"
                      >
                        Sign up
                        <ArrowRight size={15} />
                      </Link>
                    </div>
                  </article>
                )
              })}
            </div>

            <div className="mt-16 border-t border-[#DDE7DF] pt-12">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#24834B]">
                    From donation to delivery
                  </p>
                  <h3 className="mt-2 text-3xl font-extrabold tracking-[-0.04em]">
                    Real community giving, in action.
                  </h3>
                </div>
                <p className="max-w-xl text-sm leading-6 text-[#65756A]">
                  These are real photographs from documented donation
                  programs—not Give U Forward delivery records. Sign in to
                  follow your own items.
                </p>
              </div>

              <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {deliveredExamples.map((item, index) => (
                  <article
                    key={item.title}
                    data-reveal
                    data-reveal-delay={String(index + 1)}
                    className="overflow-hidden rounded-[22px] border border-[#DEE7E0] bg-white shadow-[0_8px_30px_rgba(23,37,28,0.04)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_38px_rgba(23,37,28,0.09)]"
                  >
                    <div className="relative overflow-hidden bg-[#E4F2E8]">
                      <img
                        src={item.image}
                        alt={item.alt}
                        loading="lazy"
                        className={`aspect-[16/10] w-full object-cover transition-transform duration-500 hover:scale-105 ${item.imagePosition}`}
                      />
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-extrabold text-[#24834B] shadow-sm">
                        <BadgeCheck size={14} />
                        Real donation story
                      </span>
                    </div>
                    <div className="p-4">
                      <div>
                        <h4 className="font-extrabold text-[#17251C]">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-xs font-semibold text-[#65756A]">
                          {item.category}
                        </p>
                      </div>
                      <p className="mt-3 text-sm leading-6 text-[#526259]">
                        {item.description}
                      </p>
                      <a
                        href={item.source}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-3 inline-flex text-xs font-bold text-[#24834B] underline decoration-[#9BC8A5] underline-offset-2 hover:text-[#1D6F3E]"
                      >
                        Photo: {item.credit}
                        {item.license && " · License"}
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          className="scroll-mt-10 bg-[#17251C] px-5 py-20 text-white sm:px-8 sm:py-28"
        >
          <div className="mx-auto max-w-[1240px]">
            <div className="grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-20">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#80D59C]">
                  Thoughtful by design
                </p>
                <h2 className="mt-4 text-4xl font-extrabold leading-[1.06] tracking-[-0.045em] sm:text-5xl">
                  Technology assists. People decide.
                </h2>
                <p className="mt-6 text-base leading-7 text-[#AEBBB2]">
                  Staff assess each item using its photos, details and a
                  quality-and-safety checklist. NGOs independently accept what
                  fits their needs.
                </p>
              </div>
              <div className="grid gap-px overflow-hidden rounded-[26px] border border-white/10 bg-white/10 sm:grid-cols-2">
                {workflow.map((step) => {
                  const Icon = step.icon
                  return (
                    <div
                      key={step.number}
                      data-reveal
                      data-reveal-delay={String((Number(step.number) - 1) % 4)}
                      className="workflow-card group bg-[#1C2E22] p-7 sm:p-8"
                    >
                      <div className="flex items-center justify-between">
                        <Icon
                          className="workflow-icon text-[#80D59C]"
                          size={25}
                          strokeWidth={1.7}
                        />
                        <span className="text-xs font-extrabold tracking-[0.14em] text-white/35">
                          {step.number}
                        </span>
                      </div>
                      <h3 className="mt-8 text-xl font-extrabold tracking-[-0.025em]">
                        {step.title}
                      </h3>
                      <p className="mt-3 text-sm leading-6 text-[#AEBBB2]">
                        {step.copy}
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </section>

        <section className="px-5 py-20 sm:px-8 sm:py-24">
          <div className="cta-card mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-7 rounded-[30px] bg-[#E4F2E8] p-8 sm:p-12 md:flex-row md:items-center">
            <div>
              <p className="text-sm font-extrabold text-[#24834B]">
                Ready when you are
              </p>
              <h2 className="mt-2 max-w-[680px] text-3xl font-extrabold tracking-[-0.04em] sm:text-4xl">
                Your unused item could be someone’s fresh start.
              </h2>
            </div>
            <a
              href="#access"
              className="inline-flex min-h-13 shrink-0 items-center gap-2 rounded-full bg-[#24834B] px-6 text-sm font-extrabold text-white transition-all hover:-translate-y-0.5 hover:bg-[#1D6F3E]"
            >
              Find your account
              <ChevronRight size={17} />
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE5DE] px-5 py-8 sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-5 text-sm text-[#65756A] sm:flex-row sm:items-center sm:justify-between">
          <Brand compact />
          <p>Give U Forward · Tumakuru pilot · Built for accountable giving</p>
        </div>
      </footer>
    </div>
  )
}
