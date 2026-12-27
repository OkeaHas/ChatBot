import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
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
      className={`${jakarta.variable} ${jetbrains.variable} h-full`}
      suppressHydrationWarning
    >
      <body className="h-full overflow-hidden antialiased">
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        {children}
      </body>
    </html>
  );
}
