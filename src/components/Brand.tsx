import { ArrowUpRight, HandHeart, Leaf } from "lucide-react"
import { Link } from "react-router"

type BrandProps = {
  compact?: boolean
  light?: boolean
}

export default function Brand({ compact = false, light = false }: BrandProps) {
  return (
    <Link
      to="/"
      className="group inline-flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#24834B]"
      aria-label="Give U Forward home"
    >
      <span
        className={`relative grid size-11 shrink-0 place-items-center rounded-[15px] ${
          light ? "bg-white text-[#24834B]" : "bg-[#24834B] text-white"
        } shadow-[0_8px_24px_rgba(36,131,75,0.16)] transition-transform duration-300 group-hover:-translate-y-0.5`}
      >
        <HandHeart size={24} strokeWidth={1.8} aria-hidden="true" />
        <Leaf
          size={12}
          strokeWidth={2.2}
          className="absolute right-1.5 top-1.5"
          aria-hidden="true"
        />
        <ArrowUpRight
          size={11}
          strokeWidth={2.5}
          className="absolute bottom-1 right-1"
          aria-hidden="true"
        />
      </span>
      <span className={compact ? "hidden sm:block" : "block"}>
        <span
          className={`block text-[17px] font-extrabold tracking-[-0.03em] ${
            light ? "text-white" : "text-[#17251C]"
          }`}
        >
          Give U Forward
        </span>
        <span
          className={`block text-[9px] font-bold uppercase tracking-[0.18em] ${
            light ? "text-white/65" : "text-[#65756A]"
          }`}
        >
          Every donation moves forward
        </span>
      </span>
    </Link>
  )
}
