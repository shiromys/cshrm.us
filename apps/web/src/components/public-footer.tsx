import Link from "next/link";
import { CsHrmLogo } from "@/components/cshrm-logo";

export function PublicFooter() {
  return (
    <footer className="bg-slate-900 text-slate-400">
      <div className="max-w-6xl mx-auto px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">

          {/* Brand + address */}
          <div className="col-span-1 md:col-span-2">
            <Link href="/" className="flex items-center gap-2.5 font-bold text-xl mb-4">
              <CsHrmLogo size={36} />
              <span className="text-white">CloudSource</span>
              <span className="text-pub-400">HRM</span>
            </Link>
            <p className="text-sm leading-relaxed max-w-xs mb-5">
              The recruiter member portal for the CHRM NEXUS ecosystem. Manage contacts, send requirements, and build hotlists — all from one place.
            </p>
            {/* Company address */}
            <div className="text-xs text-slate-500 leading-relaxed mb-5">
              <p className="font-semibold text-slate-400 mb-1">Shiro Technologies LLC</p>
              <p>5080 Spectrum Drive, Suite 575E</p>
              <p>Addison, Texas 75001, USA</p>
            </div>
            {/* Contact email */}
            <a
              href="mailto:info@cloudsourcehrm.us"
              className="text-sm text-pub-400 hover:text-white transition-colors"
            >
              info@cloudsourcehrm.us
            </a>
            {/* Social icons */}
            <div className="flex gap-3 mt-4">
              <a
                href="#"
                aria-label="LinkedIn"
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-pub-600 flex items-center justify-center transition-colors"
              >
                {/* LinkedIn icon */}
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                </svg>
              </a>
              <a
                href="#"
                aria-label="X (Twitter)"
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-pub-600 flex items-center justify-center transition-colors"
              >
                {/* X / Twitter icon */}
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
              </a>
            </div>
          </div>

          {/* Product */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">Product</h4>
            <ul className="space-y-2 text-sm">
              <li><Link href="/#features" className="hover:text-white transition-colors">Features</Link></li>
              <li><Link href="/pricing" className="hover:text-white transition-colors">Pricing</Link></li>
              <li><Link href="/register" className="hover:text-white transition-colors">Get started</Link></li>
              <li><Link href="/login" className="hover:text-white transition-colors">Sign in</Link></li>
              <li><Link href="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
            </ul>
          </div>

          {/* Ecosystem */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">Ecosystem</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <a href="https://www.cloudsourcehrm.com" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                  CHRM NEXUS Platform
                </a>
              </li>
              <li>
                <a href="https://cloudsourcehrm.net" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                  Rate Calculator & Tools
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Shiro Technologies LLC. All rights reserved.</p>
          <div className="flex gap-6">
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms of Use</Link>
            <Link href="/refund" className="hover:text-white transition-colors">Refund Policy</Link>
            <Link href="/contact" className="hover:text-white transition-colors">Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
