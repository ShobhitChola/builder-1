import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Swiggy Voice Companion",
  description:
    "Order food on Swiggy entirely by voice. Built screen-reader-first for blind and low-vision users.",
};

export const viewport: Viewport = {
  // Allow zoom — never disable user scaling (WCAG 1.4.4).
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
