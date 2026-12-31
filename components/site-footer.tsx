import Image from "next/image";
import Link from "next/link";
import { getNavGroups } from "@/lib/nav-groups";
import { landing, type Locale } from "@/lib/landing-data";

const opensNewTab = { ko: " (새 탭에서 열림)", en: " (opens in a new tab)" } as const;

export function SiteFooter({ locale }: { locale: Locale }) {
  return <footer className="site-footer st-foot">
    <div className="st-wrap site-footer__in">
      <div>
        <Image src="/images/brand/wordmark.png" alt="SNU SemiCon" width={640} height={119} sizes="180px" />
        <p>{landing[locale].school}</p>
      </div>
      <nav className="site-footer__map" aria-label={locale === "ko" ? "사이트맵" : "Site map"}>
        {getNavGroups(locale).map((group) => <div key={group.key}><p>{group.label}</p>
          <ul>{group.items.map(([href, label]) => <li key={href}><Link href={`/${locale}${href}`}>{label}</Link></li>)}</ul></div>)}
      </nav>
    </div>
    <div className="st-wrap site-footer__credit">
      <span>© SNU SemiCon</span>
      <span>Made by <a href="https://github.com/Dojaegyum" target="_blank" rel="noreferrer">Dojaegyum<span className="sr-only">{opensNewTab[locale]}</span></a></span>
      <span className="site-footer__contact">
        <a href="mailto:snusemiconductor@gmail.com">snusemiconductor@gmail.com</a>
        <a href="https://www.instagram.com/snu.ssc/" target="_blank" rel="noreferrer">Instagram @snu.ssc<span className="sr-only">{opensNewTab[locale]}</span></a>
      </span>
    </div>
  </footer>;
}
