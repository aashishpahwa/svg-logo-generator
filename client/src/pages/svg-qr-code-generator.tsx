import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";
import { AlertTriangle, Copy, Download, ImagePlus, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  contrast,
  emailPayload,
  encodeQr,
  formatBytes,
  normHex,
  phonePayload,
  qrToSvg,
  smsPayload,
  urlPayload,
  vcardPayload,
  wifiPayload,
  type Ecc,
  type EyeStyle,
  type ModuleStyle,
} from "@/lib/qr";
import { QR_FAQ, SvgQrCodeGeneratorSeoContent } from "@/components/svg-qr-code-generator-seo-content";

/*
 * /svg-qr-code-generator. Everything runs in the browser: the payload is built from the form,
 * encoded, and drawn as SVG on every change (a few milliseconds even for large codes). No
 * account, no credits, no network.
 */

const SITE = "https://svglogogenerator.com";
const PATH = "/svg-qr-code-generator";
const TITLE = PAGE_HEAD["/svg-qr-code-generator"].title;
const DESCRIPTION = PAGE_HEAD["/svg-qr-code-generator"].description;

const TYPES = [
  { id: "url", label: "Link" },
  { id: "text", label: "Text" },
  { id: "wifi", label: "Wi-Fi" },
  { id: "email", label: "Email" },
  { id: "phone", label: "Phone" },
  { id: "sms", label: "SMS" },
  { id: "vcard", label: "Contact" },
] as const;
type QrType = (typeof TYPES)[number]["id"];

const MODULE_STYLES: { id: ModuleStyle; label: string }[] = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "dots", label: "Dots" },
];
const EYE_STYLES: { id: EyeStyle; label: string }[] = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "circle", label: "Circle" },
];
const ECCS: { id: Ecc; note: string }[] = [
  { id: "L", note: "7%" },
  { id: "M", note: "15%" },
  { id: "Q", note: "25%" },
  { id: "H", note: "30%" },
];
const MARGINS = [2, 4, 6];
const LOGO_SIZES = [
  { id: 0.18, label: "Small" },
  { id: 0.22, label: "Medium" },
  { id: 0.26, label: "Large" },
];
const PNG_SIZES = [512, 1024, 2048];
const SAMPLE = `${SITE}${PATH}`;
const MAX_LOGO_BYTES = 1.5 * 1024 * 1024;

type Form = {
  url: string;
  text: string;
  wifi: { ssid: string; password: string; security: "WPA" | "WEP" | "nopass"; hidden: boolean };
  email: { to: string; subject: string; body: string };
  phone: string;
  sms: { number: string; message: string };
  vcard: { first: string; last: string; org: string; title: string; phone: string; email: string; url: string };
};

const EMPTY: Form = {
  url: "",
  text: "",
  wifi: { ssid: "", password: "", security: "WPA", hidden: false },
  email: { to: "", subject: "", body: "" },
  phone: "",
  sms: { number: "", message: "" },
  vcard: { first: "", last: "", org: "", title: "", phone: "", email: "", url: "" },
};

function payloadFor(type: QrType, f: Form) {
  switch (type) {
    case "url":
      return urlPayload(f.url);
    case "text":
      return f.text;
    case "wifi":
      return wifiPayload(f.wifi);
    case "email":
      return emailPayload(f.email);
    case "phone":
      return phonePayload(f.phone);
    case "sms":
      return smsPayload(f.sms);
    case "vcard":
      return vcardPayload(f.vcard);
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------------------------------------ */
/* Small controls                                                                               */
/* ------------------------------------------------------------------------------------------ */

function Seg<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { id: T; label: ReactNode; note?: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.id === value);
  const move = (d: number) => {
    const i = (idx + d + options.length) % options.length;
    onChange(options[i].id);
    refs.current[i]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("seg flex w-full", disabled && "pointer-events-none opacity-50")}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          move(1);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      {options.map((o, i) => {
        const on = o.id === value;
        return (
          <button
            key={String(o.id)}
            ref={(el) => (refs.current[i] = el)}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            className="seg-item flex-1 items-center"
            onClick={() => onChange(o.id)}
          >
            <span>{o.label}</span>
            {o.note && <small>{o.note}</small>}
          </button>
        );
      })}
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children}
      {hint && <p className="field-hint mt-1.5">{hint}</p>}
    </div>
  );
}

function ColorField({ id, label, value, onChange, disabled }: { id: string; label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className={cn(disabled && "opacity-45")}>
      <label htmlFor={`${id}-hex`} className="field-label">
        {label}
      </label>
      <div className="flex items-stretch gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-[46px] w-12 flex-none cursor-pointer rounded-[4px] border border-[color:var(--hair-strong)] bg-board p-1 disabled:cursor-not-allowed"
        />
        <input
          id={`${id}-hex`}
          className="field t-data min-w-0 !text-[0.875rem] uppercase"
          value={draft}
          disabled={disabled}
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          onChange={(e) => {
            setDraft(e.target.value);
            const hex = normHex(e.target.value);
            if (hex) onChange(hex);
          }}
          onBlur={() => setDraft(value)}
        />
      </div>
    </div>
  );
}

function Group({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="border-t border-[color:var(--hair)] p-5 sm:p-7 md:px-9">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="t-m font-bold tracking-[-0.015em]">{title}</h2>
        {aside}
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Page                                                                                         */
/* ------------------------------------------------------------------------------------------ */

export default function SvgQrCodeGenerator() {
  const id = useId();
  const { toast } = useToast();
  const [type, setType] = useState<QrType>("url");
  const [form, setForm] = useState<Form>(EMPTY);
  const [moduleStyle, setModuleStyle] = useState<ModuleStyle>("square");
  const [eyeStyle, setEyeStyle] = useState<EyeStyle>("square");
  const [fg, setFg] = useState("#111113");
  const [eye, setEye] = useState("#111113");
  const [eyeLinked, setEyeLinked] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [ecc, setEcc] = useState<Ecc>("M");
  const [margin, setMargin] = useState(4);
  const [logo, setLogo] = useState<{ src: string; name: string } | null>(null);
  const [logoScale, setLogoScale] = useState(0.22);
  const [pngSize, setPngSize] = useState(1024);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const typeRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const payload = payloadFor(type, form);
  const isSample = !payload;
  const effectiveEcc: Ecc = logo ? "H" : ecc;
  const eyeColor = eyeLinked ? fg : eye;

  const result = useMemo(() => {
    const text = payload || SAMPLE;
    try {
      const m = encodeQr(text, effectiveEcc);
      const svg = qrToSvg(m, {
        moduleStyle,
        eyeStyle,
        fg,
        eye: eyeColor,
        bg: transparent ? null : bg,
        margin,
        px: 512,
        logo: logo?.src ?? null,
        logoScale,
      });
      return { ok: true as const, svg, m, bytes: new Blob([svg]).size };
    } catch {
      return { ok: false as const };
    }
  }, [payload, effectiveEcc, moduleStyle, eyeStyle, fg, eyeColor, bg, transparent, margin, logo, logoScale]);

  const previewSrc = result.ok ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}` : "";

  // scan warnings: low contrast, light code on a dark ground
  const warnings: string[] = [];
  if (!transparent) {
    const c = contrast(fg, bg);
    const ce = contrast(eyeColor, bg);
    if (c.inverted || ce.inverted) warnings.push("The code is lighter than its background. Many phone cameras cannot read light-on-dark codes.");
    else if (Math.min(c.ratio, ce.ratio) < 4) warnings.push("The colours are close together, so some phones may struggle to scan it. Use a darker code or a lighter background.");
  } else if (contrast(fg, "#ffffff").ratio < 4) {
    warnings.push("With a transparent background, a light code can vanish. Place it on a light surface or pick a darker colour.");
  }
  if (moduleStyle === "dots" && effectiveEcc === "L") warnings.push("Dots with error correction L leave little room for mistakes. M or higher scans more reliably.");

  const baseName = `qr-${type === "url" ? "code" : type}`;

  const downloadSvg = () => {
    if (!result.ok) return;
    download(new Blob([result.svg], { type: "image/svg+xml" }), `${baseName}.svg`);
  };

  const downloadPng = async () => {
    if (!result.ok) return;
    // a whole number of pixels per module, so every module edge lands on a pixel edge
    const total = result.m.size + margin * 2;
    const px = Math.max(total, Math.round(pngSize / total) * total);
    const svg = result.svg.replace(/ width="\d+" height="\d+"/, ` width="${px}" height="${px}"`);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.drawImage(img, 0, 0, px, px);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("no blob");
      download(blob, `${baseName}-${px}.png`);
    } catch {
      toast({ title: "The PNG could not be made", description: "Your browser blocked it. Download the SVG instead.", variant: "destructive" });
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const copySvg = async () => {
    if (!result.ok) return;
    try {
      await navigator.clipboard.writeText(result.svg);
      toast({ title: "SVG code copied", description: `${formatBytes(result.bytes)} of markup on your clipboard.` });
    } catch {
      toast({ title: "Could not copy", description: "Your browser blocked the clipboard. Download the SVG instead.", variant: "destructive" });
    }
  };

  const onLogo = (file?: File) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) {
      toast({ title: "That file is not a picture", description: "Use a PNG, JPG, WebP or SVG.", variant: "destructive" });
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast({ title: "That logo is too large", description: "Use a file under 1.5 MB. It is embedded in the QR file.", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo({ src: String(reader.result), name: file.name });
    reader.readAsDataURL(file);
  };

  const status = result.ok
    ? `${isSample ? "Sample" : "Your"} QR code, version ${result.m.version}, ${result.m.size} by ${result.m.size} modules, ${formatBytes(result.bytes)}`
    : "Too much content for one QR code";

  const typeIndex = TYPES.findIndex((t) => t.id === type);
  const moveType = (d: number) => {
    const i = (typeIndex + d + TYPES.length) % TYPES.length;
    setType(TYPES[i].id);
    typeRefs.current[i]?.focus();
  };

  return (
    <>
      <Helmet>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <meta name="keywords" content="svg qr code generator, qr code generator, free qr code generator, qr code svg, vector qr code, qr code with logo, wifi qr code, vcard qr code, custom qr code" />
        <link rel="canonical" href={`${SITE}${PATH}`} />
        <meta property="og:title" content="Free SVG QR Code Generator" />
        <meta property="og:description" content="Make a QR code and download it as a clean SVG or PNG. Custom colours, styles and logo. Free, no sign-up, never expires." />
        <meta property="og:url" content={`${SITE}${PATH}`} />
        <meta name="twitter:title" content="Free SVG QR Code Generator" />
        <meta name="twitter:description" content="Make a QR code and download it as a clean SVG or PNG. Free, no sign-up, never expires." />
        <script type="application/ld+json">
          {JSON.stringify([
            {
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "SVG QR Code Generator",
              url: `${SITE}${PATH}`,
              applicationCategory: "DesignApplication",
              operatingSystem: "Web",
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              description: DESCRIPTION,
              featureList: [
                "SVG and PNG download",
                "Link, text, Wi-Fi, email, phone, SMS and vCard QR codes",
                "Custom colours, module and corner styles",
                "Logo in the centre",
                "Error correction L, M, Q and H",
                "Runs in the browser, no sign-up",
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: QR_FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
            {
              "@context": "https://schema.org",
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "SVG Logo Generator", item: `${SITE}/` },
                { "@type": "ListItem", position: 2, name: "SVG QR Code Generator", item: `${SITE}${PATH}` },
              ],
            },
          ])}
        </script>
      </Helmet>

      {/* hero */}
      <section className="shell pt-10 md:pt-16" aria-labelledby={`${id}-title`}>
        <div className="grid-12 items-end gap-y-6">
          <div className="col-span-12 lg:col-span-8">
            <h1 id={`${id}-title`} className="t-xl">
              SVG QR code generator
            </h1>
            <p className="t-m mt-5 max-w-[50ch] muted">
              Make a QR code for a link, Wi-Fi, contact or text, style it, and download a clean SVG or PNG. Free, no sign-up,
              and it never expires.
            </p>
          </div>
        </div>
      </section>

      <section className="shell mt-10 md:mt-14" aria-label="QR code generator">
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>
        <div className="grid-12 items-start gap-y-10">
          {/* ---------- content (then, on phones, the preview, then the style) ---------- */}
          <div className="col-span-12 lg:col-span-7 lg:row-start-1">
            <div className="artboard-label">
              <b>Artboard 1</b> · Content
            </div>
            <form className="artboard" aria-label="QR code content" onSubmit={(e) => e.preventDefault()}>
              <div className="p-5 sm:p-7 md:p-9">
                <h2 className="t-m font-bold tracking-[-0.015em]" id={`${id}-type`}>
                  What should the code do?
                </h2>
                <div
                  role="radiogroup"
                  aria-labelledby={`${id}-type`}
                  className="mt-4 flex flex-wrap gap-2"
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                      e.preventDefault();
                      moveType(1);
                    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                      e.preventDefault();
                      moveType(-1);
                    }
                  }}
                >
                  {TYPES.map((t, i) => {
                    const on = t.id === type;
                    return (
                      <button
                        key={t.id}
                        ref={(el) => (typeRefs.current[i] = el)}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        tabIndex={on ? 0 : -1}
                        className="chip min-h-10 px-4 text-sm"
                        onClick={() => setType(t.id)}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                <div key={type} className="step-in mt-6 grid gap-5 sm:grid-cols-2">
                  {type === "url" && (
                    <Field id={`${id}-url`} label="Website link" className="sm:col-span-2" hint="Links without https:// get it added, so phones open them as a web page.">
                      <input
                        id={`${id}-url`}
                        type="url"
                        inputMode="url"
                        className="field field-xl"
                        placeholder="https://yourbrand.com"
                        value={form.url}
                        onChange={(e) => set("url", e.target.value)}
                        autoComplete="url"
                        spellCheck={false}
                      />
                    </Field>
                  )}

                  {type === "text" && (
                    <Field id={`${id}-text`} label="Text" className="sm:col-span-2" hint={<span className="t-data">{new TextEncoder().encode(form.text).length} bytes</span>}>
                      <textarea
                        id={`${id}-text`}
                        className="field min-h-[132px] resize-y"
                        placeholder="Any text, up to about 2,900 characters"
                        value={form.text}
                        onChange={(e) => set("text", e.target.value)}
                      />
                    </Field>
                  )}

                  {type === "wifi" && (
                    <>
                      <Field id={`${id}-ssid`} label="Network name (SSID)">
                        <input id={`${id}-ssid`} className="field" value={form.wifi.ssid} onChange={(e) => set("wifi", { ...form.wifi, ssid: e.target.value })} autoComplete="off" spellCheck={false} placeholder="Cafe Guest" />
                      </Field>
                      <Field id={`${id}-pass`} label="Password">
                        <input
                          id={`${id}-pass`}
                          className="field"
                          value={form.wifi.password}
                          disabled={form.wifi.security === "nopass"}
                          onChange={(e) => set("wifi", { ...form.wifi, password: e.target.value })}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={form.wifi.security === "nopass" ? "No password" : "Network password"}
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <span className="field-label" id={`${id}-sec`}>
                          Security
                        </span>
                        <Seg
                          label="Wi-Fi security"
                          value={form.wifi.security}
                          onChange={(v) => set("wifi", { ...form.wifi, security: v })}
                          options={[
                            { id: "WPA", label: "WPA / WPA2 / WPA3" },
                            { id: "WEP", label: "WEP" },
                            { id: "nopass", label: "None" },
                          ]}
                        />
                        <label className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2.5 text-[0.875rem] font-medium">
                          <input type="checkbox" className="h-4 w-4 accent-[color:var(--anchor)]" checked={form.wifi.hidden} onChange={(e) => set("wifi", { ...form.wifi, hidden: e.target.checked })} />
                          Hidden network
                        </label>
                      </div>
                    </>
                  )}

                  {type === "email" && (
                    <>
                      <Field id={`${id}-to`} label="Email address" className="sm:col-span-2">
                        <input id={`${id}-to`} type="email" inputMode="email" className="field" value={form.email.to} onChange={(e) => set("email", { ...form.email, to: e.target.value })} placeholder="hello@yourbrand.com" />
                      </Field>
                      <Field id={`${id}-subject`} label="Subject (optional)" className="sm:col-span-2">
                        <input id={`${id}-subject`} className="field" value={form.email.subject} onChange={(e) => set("email", { ...form.email, subject: e.target.value })} />
                      </Field>
                      <Field id={`${id}-body`} label="Message (optional)" className="sm:col-span-2">
                        <textarea id={`${id}-body`} className="field min-h-[96px] resize-y" value={form.email.body} onChange={(e) => set("email", { ...form.email, body: e.target.value })} />
                      </Field>
                    </>
                  )}

                  {type === "phone" && (
                    <Field id={`${id}-phone`} label="Phone number" className="sm:col-span-2" hint="Include the country code, for example +44 or +1.">
                      <input id={`${id}-phone`} type="tel" inputMode="tel" className="field field-xl" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+1 555 123 4567" autoComplete="tel" />
                    </Field>
                  )}

                  {type === "sms" && (
                    <>
                      <Field id={`${id}-smsto`} label="Phone number" className="sm:col-span-2">
                        <input id={`${id}-smsto`} type="tel" inputMode="tel" className="field" value={form.sms.number} onChange={(e) => set("sms", { ...form.sms, number: e.target.value })} placeholder="+1 555 123 4567" />
                      </Field>
                      <Field id={`${id}-smsmsg`} label="Message (optional)" className="sm:col-span-2">
                        <textarea id={`${id}-smsmsg`} className="field min-h-[96px] resize-y" value={form.sms.message} onChange={(e) => set("sms", { ...form.sms, message: e.target.value })} />
                      </Field>
                    </>
                  )}

                  {type === "vcard" && (
                    <>
                      {(
                        [
                          ["first", "First name", "text", "given-name"],
                          ["last", "Last name", "text", "family-name"],
                          ["org", "Company", "text", "organization"],
                          ["title", "Job title", "text", "organization-title"],
                          ["phone", "Phone", "tel", "tel"],
                          ["email", "Email", "email", "email"],
                          ["url", "Website", "url", "url"],
                        ] as const
                      ).map(([k, label, t, ac]) => (
                        <Field key={k} id={`${id}-vc-${k}`} label={label} className={k === "url" ? "sm:col-span-2" : undefined}>
                          <input
                            id={`${id}-vc-${k}`}
                            type={t}
                            className="field"
                            value={form.vcard[k]}
                            onChange={(e) => set("vcard", { ...form.vcard, [k]: e.target.value })}
                            autoComplete={ac}
                          />
                        </Field>
                      ))}
                    </>
                  )}
                </div>
              </div>

            </form>
          </div>

          {/* ---------- preview ---------- */}
          <div className="col-span-12 self-start lg:sticky lg:top-24 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1">
            <div className="artboard-label">
              <b>Artboard 2</b> · {isSample ? "Sample" : "Your code"}
            </div>
            <div className="artboard">
              <div className="checker relative aspect-square overflow-hidden rounded-t-[3px] lg:aspect-auto lg:h-[min(50vh,520px)] lg:min-h-[300px]">
                {result.ok ? (
                  <img
                    src={previewSrc}
                    alt={isSample ? "Sample QR code linking to this page" : "Preview of your QR code"}
                    width={512}
                    height={512}
                    className={cn("absolute inset-0 m-auto h-[86%] w-[86%] object-contain transition-opacity duration-300", isSample && "opacity-35")}
                    draggable={false}
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
                    <AlertTriangle className="h-6 w-6 text-[#d1291b]" aria-hidden="true" />
                    <p className="max-w-[30ch] font-medium">Too much content for one QR code.</p>
                    <p className="t-meta max-w-[34ch]">Shorten it, or lower the error correction to fit more.</p>
                  </div>
                )}
                {isSample && result.ok && (
                  <p className="absolute inset-x-0 bottom-4 text-center">
                    <span className="tag tag-light">Sample · add your content</span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[color:var(--hair)] px-5 py-3 sm:px-6">
                {result.ok ? (
                  <>
                    <span className="t-data">v{result.m.version}</span>
                    <span className="t-data">
                      {result.m.size}×{result.m.size}
                    </span>
                    <span className="t-data">ECC {effectiveEcc}</span>
                    <span className="t-data ml-auto text-ink">{formatBytes(result.bytes)} SVG</span>
                  </>
                ) : (
                  <span className="t-data">No code</span>
                )}
              </div>

              {warnings.length > 0 && (
                <ul className="space-y-2 border-t border-[color:var(--hair)] px-5 py-4 sm:px-6">
                  {warnings.map((w) => (
                    <li key={w} className="flex gap-2.5 text-[0.8125rem] leading-snug text-[color:var(--ink-2)]">
                      <AlertTriangle className="mt-[1px] h-4 w-4 flex-none text-[#d1291b]" aria-hidden="true" />
                      {w}
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-3 rounded-b-[4px] border-t border-[color:var(--hair)] bg-[#f7f7f4] p-5 sm:p-6">
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={downloadSvg} disabled={!result.ok || isSample}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download SVG</span>
                  <span className="t-data opacity-70">· free</span>
                </button>
                <div className="flex gap-2">
                  <button type="button" className="btn flex-1" onClick={downloadPng} disabled={!result.ok || isSample}>
                    <span>PNG</span>
                  </button>
                  <div className="w-[56%] flex-none">
                    <Seg label="PNG size in pixels" value={pngSize} onChange={setPngSize} options={PNG_SIZES.map((s) => ({ id: s, label: <span className="t-data">{s}</span> }))} />
                  </div>
                </div>
                <button type="button" className="btn-quiet w-full justify-center" onClick={copySvg} disabled={!result.ok || isSample}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copy SVG code
                </button>
                <p className="t-meta pt-1 text-center">Made in your browser. Nothing you type is uploaded. Scan it once before you print.</p>
              </div>
            </div>
          </div>
          {/* ---------- style ---------- */}
          <div className="col-span-12 lg:col-span-7 lg:row-start-2">
            <div className="artboard-label">
              <b>Artboard 3</b> · Style
            </div>
            <form className="artboard [&>div:first-child]:border-t-0" aria-label="QR code style" onSubmit={(e) => e.preventDefault()}>
              <Group title="Shape">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <span className="field-label">Modules</span>
                    <Seg label="Module shape" value={moduleStyle} onChange={setModuleStyle} options={MODULE_STYLES} />
                  </div>
                  <div>
                    <span className="field-label">Corner eyes</span>
                    <Seg label="Corner eye shape" value={eyeStyle} onChange={setEyeStyle} options={EYE_STYLES} />
                  </div>
                </div>
              </Group>

              <Group
                title="Colour"
                aside={
                  <button
                    type="button"
                    className="btn-quiet !px-2 text-[0.8125rem]"
                    onClick={() => {
                      setFg("#111113");
                      setEye("#111113");
                      setEyeLinked(true);
                      setBg("#ffffff");
                      setTransparent(false);
                    }}
                  >
                    Reset
                  </button>
                }
              >
                <div className="grid gap-5 sm:grid-cols-3">
                  <ColorField id={`${id}-fg`} label="Code" value={fg} onChange={setFg} />
                  <div>
                    <ColorField
                      id={`${id}-eye`}
                      label="Corner eyes"
                      value={eyeColor}
                      onChange={(v) => {
                        setEye(v);
                        setEyeLinked(false);
                      }}
                    />
                    <label className="mt-2 inline-flex min-h-8 cursor-pointer items-center gap-2 text-[0.8125rem] font-medium">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[color:var(--anchor)]"
                        checked={eyeLinked}
                        onChange={(e) => {
                          if (!e.target.checked) setEye(fg);
                          setEyeLinked(e.target.checked);
                        }}
                      />
                      Same as code
                    </label>
                  </div>
                  <div>
                    <ColorField id={`${id}-bg`} label="Background" value={bg} onChange={setBg} disabled={transparent} />
                    <label className="mt-2 inline-flex min-h-8 cursor-pointer items-center gap-2 text-[0.8125rem] font-medium">
                      <input type="checkbox" className="h-4 w-4 accent-[color:var(--anchor)]" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
                      Transparent
                    </label>
                  </div>
                </div>
              </Group>

              <Group title="Logo" aside={<span className="t-meta">Optional · forces error correction H</span>}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    onLogo(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                {logo ? (
                  <div className="grid items-end gap-5 sm:grid-cols-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <img src={logo.src} alt="" className="checker h-12 w-12 flex-none rounded-[4px] border border-[color:var(--hair)] object-contain p-1" />
                      <span className="min-w-0 truncate text-[0.875rem] font-medium" title={logo.name}>
                        {logo.name}
                      </span>
                      <button type="button" className="btn-quiet ml-auto flex-none !px-2" onClick={() => setLogo(null)} aria-label="Remove logo">
                        <X className="h-4 w-4" aria-hidden="true" /> Remove
                      </button>
                    </div>
                    <div>
                      <span className="field-label">Logo size</span>
                      <Seg label="Logo size" value={logoScale} onChange={setLogoScale} options={LOGO_SIZES} />
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="flex w-full items-center justify-center gap-3 rounded-[4px] border border-dashed border-[color:var(--hair-strong)] bg-[#f7f7f4] px-4 py-5 text-[0.9375rem] font-medium transition-colors hover:border-ink"
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      onLogo(e.dataTransfer.files?.[0]);
                    }}
                  >
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                    Add a logo
                    <span className="t-meta font-normal">PNG, JPG, WebP or SVG</span>
                  </button>
                )}
              </Group>

              <Group title="Scanning">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <span className="field-label">Error correction</span>
                    <Seg label="Error correction" value={effectiveEcc} onChange={setEcc} options={ECCS.map((e) => ({ id: e.id, label: e.id, note: e.note }))} disabled={!!logo} />
                    <p className="field-hint mt-1.5">How much of the code can be damaged and still scan.</p>
                  </div>
                  <div>
                    <span className="field-label">Quiet zone</span>
                    <Seg label="Quiet zone in modules" value={margin} onChange={setMargin} options={MARGINS.map((m) => ({ id: m, label: String(m), note: m === 4 ? "standard" : "modules" }))} />
                    <p className="field-hint mt-1.5">The empty border scanners need. Keep 4 for print.</p>
                  </div>
                </div>
              </Group>
            </form>
          </div>
        </div>
      </section>

      <SvgQrCodeGeneratorSeoContent />
    </>
  );
}
