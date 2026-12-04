import { Link } from "wouter";
import { SeoBenefits, SeoFaq, SeoFeatures, SeoIntro, SeoPage, SeoSteps } from "@/components/seo/sections";

/*
 * SEO copy for /svg-qr-code-generator. The FAQ lives in one array so the page's FAQPage
 * JSON-LD always matches the visible answers word for word.
 */

export const QR_FAQ: { q: string; a: string }[] = [
  {
    q: "Is this QR code generator really free?",
    a: "Yes. Making and downloading QR codes here is free, with no sign-in, no credits and no watermark. You can use the codes on anything, including commercial packaging and print.",
  },
  {
    q: "Do the QR codes expire?",
    a: "No. These are static QR codes: your link or text is stored inside the pattern itself, not on our servers, so the code keeps working for as long as the link it points to works. Nothing tracks the scans and nothing can be switched off later.",
  },
  {
    q: "Why download the QR code as an SVG instead of a PNG?",
    a: "An SVG is drawn with vector paths, so it stays perfectly sharp at any size, from a business card to a billboard, and printers and design apps like Illustrator, Figma, Canva and Inkscape can edit it. A PNG is a grid of pixels that goes blurry when you enlarge it. Use the SVG for print and design work, and the PNG where only a picture is accepted.",
  },
  {
    q: "Can I put my logo in the middle of the QR code?",
    a: "Yes. Upload a logo and it is placed in the centre. The generator switches to the highest error correction (H, about 30%) and clears the modules behind the logo, so phones can still read the code. Keep the logo small and test the code on a phone before you print.",
  },
  {
    q: "Which error correction level should I choose?",
    a: "M (15%) suits most screens and clean print. Choose Q (25%) or H (30%) when the code might get scratched, printed on a rough surface or covered by a logo. Higher levels add more modules, so the pattern gets denser for the same content.",
  },
  {
    q: "How small can I print a QR code?",
    a: "A good rule is at least 2 cm (about 0.8 inch) wide for a short link scanned up close, and roughly one tenth of the scanning distance for posters and signs. Keep the quiet zone (the empty border) around the code, use dark modules on a light background and test the printed proof with more than one phone.",
  },
  {
    q: "Is my data sent anywhere?",
    a: "No. The QR code is built in your browser. The link, Wi-Fi password or contact details you type never leave your device.",
  },
];

/** A small, fixed QR-like mark for the step diagrams: three eyes and a few runs of modules. */
function MiniQr({ rounded }: { rounded?: boolean }) {
  const r = rounded ? 0.5 : 0;
  // a 15 x 15 grid: eyes in three corners, data in the rest
  const cells = [
    [8, 8], [9, 8], [11, 8], [13, 8], [8, 9], [10, 9], [12, 9], [14, 9], [9, 10], [10, 10], [13, 10], [8, 11], [11, 11],
    [12, 11], [14, 11], [9, 12], [12, 12], [13, 12], [8, 13], [10, 13], [11, 13], [14, 13], [9, 14], [12, 14], [14, 14],
    [8, 2], [8, 4], [8, 5], [2, 8], [4, 8], [5, 8], [10, 8], [8, 10],
  ];
  const eye = (x: number, y: number) => (
    <g key={`eye-${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} rx={rounded ? 2 : 0} fill="#111113" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={rounded ? 1.25 : 0} fill="#fff" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={rounded ? 0.9 : 0} fill="#2340ff" />
    </g>
  );
  return (
    <svg viewBox="-1.5 -1.5 18 18" className="h-[72%] w-auto" aria-hidden="true">
      <rect x="-1.5" y="-1.5" width="18" height="18" rx="0.5" fill="#fff" />
      {[eye(0, 0), eye(8, 0), eye(0, 8)]}
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} rx={r} fill="#111113" />
      ))}
    </svg>
  );
}

export function SvgQrCodeGeneratorSeoContent() {
  return (
    <SeoPage>
      <SeoIntro id="qr-seo-intro" title="A free SVG QR code generator that prints sharp">
        Turn a link, Wi-Fi network, contact card or plain text into a <strong>QR code you can download as an SVG</strong>.
        Every code is drawn as clean vector paths, so it stays crisp on a sticker, a menu or a billboard. Style the
        modules and corners, change the colours, add your logo and download it in seconds. It is free, it needs no
        sign-in and <strong>static QR codes never expire</strong>.
      </SeoIntro>

      <SeoFeatures
        items={[
          {
            title: "Real vector output",
            body: (
              <>
                Neighbouring modules are joined into one outline, so the <strong>SVG QR code</strong> is a single small path
                with no hairline seams. It opens cleanly in Illustrator, Figma, Canva and Inkscape.
              </>
            ),
          },
          {
            title: "Styled, still scannable",
            body: (
              <>
                Pick square, rounded or dotted modules, rounded or circular corner eyes, your brand colours and a centred
                logo. The generator warns you when the colours are too close to scan.
              </>
            ),
          },
          {
            title: "Private by design",
            body: (
              <>
                The <strong>QR code maker</strong> runs entirely in your browser. Links, Wi-Fi passwords and contact details
                are never uploaded, logged or stored.
              </>
            ),
          },
        ]}
      />

      <SeoBenefits
        id="qr-seo-benefits"
        title="Everything a QR code needs, nothing it doesn't"
        items={[
          <><strong>Seven content types:</strong> website links, plain text, Wi-Fi logins, email, phone calls, SMS and vCard contact cards.</>,
          <><strong>SVG and PNG:</strong> a vector file for print and design work, and a pixel-perfect PNG at 512, 1024 or 2048 px.</>,
          <><strong>Small files:</strong> a typical link code is around 1 to 2 KB as an SVG, ready to drop inline into a web page.</>,
          <><strong>Copy the code:</strong> copy the SVG markup straight to your clipboard and paste it into HTML, React or a design tool.</>,
          <><strong>Error correction you control:</strong> choose L, M, Q or H to trade density against damage tolerance.</>,
          <><strong>No expiry, no tracking:</strong> static codes keep working forever and carry no redirect through our servers.</>,
        ]}
      />

      <SeoSteps
        id="qr-seo-steps"
        title="How to make a QR code in SVG"
        lead="From a link to a print-ready vector file in three steps."
        steps={[
          {
            title: "Add your content",
            body: "Pick what the code should do, such as open a link or join a Wi-Fi network, and fill in the details.",
            diagram: { kind: "type", label: "Website link", text: "https://yourbrand.com/menu" },
          },
          {
            title: "Style it",
            body: "Choose the module and corner shapes, set your colours and add a logo if you want one. The preview updates as you go.",
            diagram: { kind: "custom", node: <MiniQr rounded /> },
          },
          {
            title: "Download the SVG",
            body: "Download the vector SVG for print, or a PNG for anywhere that only takes pictures. Scan it with your phone before printing.",
            diagram: { kind: "custom", node: <MiniQr />, file: "qr-code.svg" },
          },
        ]}
      />

      <section className="shell mt-28 md:mt-36" aria-labelledby="qr-seo-uses">
        <div className="grid-12 gap-y-8">
          <h2 id="qr-seo-uses" className="t-l col-span-12 lg:col-span-4 lg:pr-8">
            Where people use SVG QR codes
          </h2>
          <div className="prose-vv col-span-12 lg:col-span-8">
            <p>
              <strong>Restaurant menus and table tents.</strong> Link to your online menu and print the SVG at any size
              without blur. <strong>Business cards.</strong> A vCard QR code saves your name, phone number and email to a
              contact in one scan. <strong>Packaging and labels.</strong> Vector files go straight to the printer, at the
              exact size and colour of your artwork. <strong>Guest Wi-Fi.</strong> A Wi-Fi QR code lets visitors join your
              network without typing the password. <strong>Posters, flyers and events.</strong> Send people to a ticket
              page, a sign-up form or a video.
            </p>
            <p>
              Need a logo to put in the middle? Make one with the <Link href="/" className="ilink">AI SVG logo generator</Link>,
              or turn the logo you already have into a vector with the <Link href="/image-to-svg" className="ilink">image to SVG converter</Link>.
            </p>
          </div>
        </div>
      </section>

      <SeoFaq id="qr-seo-faq" title="Frequently asked questions" items={QR_FAQ} />
    </SeoPage>
  );
}
