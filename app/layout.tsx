import type { Metadata } from "next";
import { Tajawal } from "next/font/google";
import { AuthProvider } from "@/lib/auth/context";
import { ClinicProvider } from "@/lib/clinic/context";
import { AppEntranceLoader } from "@/components/branding/AppEntranceLoader";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { THEME_INIT_SCRIPT } from "@/lib/theme/theme-script";
import "./globals.css";

const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Terra Solutions Assistant | Terra Solutions",
    template: "%s | Terra Solutions Assistant",
  },
  description:
    "Internal knowledge assistant for Terra Solutions Call Center and Support teams. Access verified company products, clinic devices, offers, and safety rules.",
  icons: {
    icon: [{ url: "/images/T_logo.svg", type: "image/svg+xml" }],
    shortcut: "/images/T_logo.svg",
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      dir="ltr"
      data-theme="dark"
      className={`${tajawal.variable} ${tajawal.className} h-full antialiased font-tajawal`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: THEME_INIT_SCRIPT,
          }}
        />
      </head>
      <body className={`${tajawal.className} min-h-full flex flex-col bg-background text-foreground antialiased font-tajawal`}>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(!sessionStorage.getItem('terra_v1_intro_shown')){document.documentElement.dataset.terraIntro='pending'}}catch{}",
          }}
        />
        <ThemeProvider>
          <AuthProvider>
            <ClinicProvider>
              <AppEntranceLoader />
              {children}
            </ClinicProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
