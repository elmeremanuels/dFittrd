import { L } from '../lib/i18n.ts';

/**
 * Everything the founder still has to decide lives here. `null` means "not decided yet":
 * the pages then fall back to honest neutral copy and the build prints a reminder (see docs/SITE.md).
 */
export const site = {
  url: 'https://curtain.fit',
  name: 'Curtain',
  tagline: 'Your private fitting room',
  /** FOUNDER: the mailbox must exist (Hostinger e-mail or a forwarder) before launch. */
  contactEmail: 'hello@curtain.fit',
  /** FOUNDER: separate privacy contact, or null to reuse contactEmail. */
  privacyEmail: null as string | null,
  /** FOUNDER: e.g. "two working days". */
  responseTime: null as string | null,
  /** FOUNDER: company legal name for the footer and imprint. Curtain is run by the founder's sole proprietorship (eenmanszaak), confirmed 2 Dec 2026. */
  legalName: 'Elmer Emanuels' as string | null,
  issue: 'Issue 01 — Autumn 2026',
  partner: {
    /** The founder calls Bohohippychic "our partner"; we describe them factually as the pilot shop. */
    name: 'Bohohippychic',
    url: 'https://bohohippychic.com.au',
    /** FOUNDER: update when the pilot goes live on their store. */
    status: 'Being set up — not live on their store yet.',
    /**
     * Where the permission below comes from. Bohohippychic granted the use of its name, logo, product photos and
     * the 3D bundles derived from them, on the website and in demos (docs/DECISIONS.md, "Pilot permission (8 Nov 2026)"; docs/REFINEMENT.md B1).
     */
    permissionSource: 'founder statement 8 Nov 2026, written confirmation held by founder',
    /** Their logo, product photos and our 3D estimates of their garments may be shown (see permissionSource).
     * The build fails if any page shows a partner image while this is false. */
    assetsApproved: false,
    /** LAUNCH GATE: Bohohippychic has agreed to be named as our pilot shop (see permissionSource). */
    nameApproved: true,
    /**
     * LAUNCH GATE (docs/REFINEMENT.md B2): the founder has looked at our 3D estimates of their garments
     * (renders/azure-estimate*, run 17b; renders/skirt-estimate*, run 17d) next to their photos and signed them off
     * for a public page that carries Bohohippychic's name. Set to true then, or take the estimates off the pages
     * (/, /3d/, /pilot/): the release build refuses while a page shows one and this is false.
     * Cleared 2 Dec 2026: the founder approved both estimates, known gaps included, for the site and the status page.
     */
    estimatesReviewed: true,
    /** FOUNDER: set to false to describe them neutrally ("an Australian boho label") instead of by name. */
    showName: false,
  },
  /**
   * LAUNCH GATE: the identity behind the waitlist (GDPR Art. 13). The release build refuses while any is empty.
   * The waitlist notice on /legal/#waitlist and the imprint use these.
   */
  company: {
    address: 'Paxtonstraat 4, 8013 RP Zwolle, the Netherlands' as string | null,
    registration: 'Dutch Chamber of Commerce (KvK) 84318392' as string | null,
    vat: 'NL003951914B31' as string | null,
  },
  /** LAUNCH GATE: true once hello@curtain.fit (or contactEmail) exists and receives mail. Founder confirmed 2 Dec 2026. */
  mailboxReady: true,
  /**
   * LAUNCH GATE: true once the waitlist notice on /legal/#waitlist is reviewed. Cleared 2 Dec 2026 by the founder's own
   * approval, not by a lawyer: the founder accepted that risk. A legal review stays advisable (docs/SITE.md).
   */
  waitlistNoticeReviewed: true,
} as const;

/** How the pilot shop is named in running text. */
export const partnerName: string = site.partner.showName ? site.partner.name : 'an Australian boho label';
/** Capitalised form for headings and the start of a sentence. */
export const PartnerName: string = site.partner.showName ? site.partner.name : 'An Australian boho label';

/** Things the build reports as still open, so they don't get forgotten before launch. */
export function openDecisions(): string[] {
  const open: string[] = [];
  if (!site.privacyEmail) open.push('privacyEmail (falls back to contactEmail)');
  if (!site.responseTime) open.push('responseTime');
  if (!site.legalName) open.push('legalName (footer, imprint)');
  return open;
}

/** Must all be cleared before the site goes public: `pnpm --filter @curtain/site build:release` fails otherwise. */
/** `showsPartnerEstimates`: the build found a page that shows one of our 3D estimates of a Bohohippychic garment. */
export function launchGates(opts: { showsPartnerEstimates?: boolean } = {}): string[] {
  const gates: string[] = [];
  if (site.partner.showName && !site.partner.nameApproved) gates.push('partner.nameApproved: Bohohippychic has not agreed to be named (or set partner.showName=false)');
  if (opts.showsPartnerEstimates && !site.partner.estimatesReviewed) gates.push('partner.estimatesReviewed: founder sign-off of the Bohohippychic 3D estimates on /, /3d/ and /pilot/ (REFINEMENT B2), or take them off the pages');
  if (!site.legalName || !site.company.address || !site.company.registration) gates.push('legalName + company.address + company.registration: needed for the imprint and the waitlist notice (GDPR Art. 13)');
  if (!site.mailboxReady) gates.push(`mailboxReady: create ${site.contactEmail} before the waitlist goes live`);
  if (!site.waitlistNoticeReviewed) gates.push('waitlistNoticeReviewed: legal review of /legal/#waitlist');
  return gates;
}

export interface NavItem {
  href: string;
  label: string;
  num: string;
}

/** The contents index: header overlay, footer and sitemap use this order. Drawn per language (lib/i18n.ts). */
export function contents(): NavItem[] {
  return [
    { href: '/how-it-works/', label: L('How it works', 'Hoe het werkt'), num: '01' },
    { href: '/3d/', label: L('The 3D estimate', 'De 3D-inschatting'), num: '02' },
    { href: '/why/', label: L('Why we do this', 'Waarom we dit doen'), num: '03' },
    { href: '/privacy-promise/', label: L('Privacy & trust', 'Privacy & vertrouwen'), num: '04' },
    { href: '/faq/', label: L('FAQ', 'Vragen'), num: '05' },
    { href: '/about/', label: L('Who we are', 'Wie we zijn'), num: '06' },
    { href: '/journal/', label: L('Journal', 'Journal'), num: '07' },
    { href: '/waitlist/', label: L('Join the waitlist', 'Op de wachtlijst'), num: '08' },
  ];
}

export function primaryNav(): { href: string; label: string }[] {
  return [
    { href: '/how-it-works/', label: L('How it works', 'Hoe het werkt') },
    { href: '/3d/', label: L('3D estimate', '3D-inschatting') },
    { href: '/why/', label: L('Why', 'Waarom') },
    { href: '/journal/', label: L('Journal', 'Journal') },
    { href: '/about/', label: L('About', 'Over ons') },
  ];
}

/** The issue line of the masthead. */
export const issue = (): string => L(site.issue, 'Nummer 01 — Herfst 2026');
