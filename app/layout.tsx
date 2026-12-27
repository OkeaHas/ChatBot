import type { Metadata } from "next";
import { Chakra_Petch, Space_Mono } from "next/font/google";
import "./globals.css";

// Header/judul pakai Chakra Petch; body & footer pakai Space Mono.
const chakra = Chakra_Petch({
  variable: "--font-chakra",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
});

const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "ChatDSC",
  description: "Ruang kerja AI internal Developer Student Club",
};

const themeInit = `(function(){try{var t=localStorage.getItem('dschat:theme');var d=document.documentElement;if(t==='light'||t==='dark'||t==='glass'){d.classList.toggle('dark',t==='dark');d.classList.toggle('glass',t==='glass');}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${chakra.variable} ${spaceMono.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="h-full overflow-hidden antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        {children}
      </body>
    </html>
  );
}
