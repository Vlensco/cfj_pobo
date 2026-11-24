import { useT } from "@/i18n";
import { shopWhatsappLink } from "@shared/contact";

/** WhatsApp's speech-bubble mark, drawn inline so it needs no icon package. */
export function WhatsAppIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M16.003 3C8.832 3 3 8.832 3 16c0 2.29.6 4.528 1.74 6.5L3 29l6.672-1.71A12.95 12.95 0 0 0 16.003 29C23.17 29 29 23.168 29 16S23.17 3 16.003 3Zm0 23.6c-1.98 0-3.92-.53-5.61-1.53l-.4-.24-3.96 1.02 1.06-3.86-.26-.4A10.56 10.56 0 0 1 5.4 16c0-5.85 4.76-10.6 10.6-10.6 5.85 0 10.6 4.75 10.6 10.6 0 5.85-4.75 10.6-10.6 10.6Zm5.81-7.94c-.32-.16-1.88-.93-2.17-1.03-.29-.11-.5-.16-.71.16-.21.32-.82 1.03-1 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.5-2.56-1.58-.95-.84-1.59-1.88-1.77-2.2-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.18.21-.32.32-.53.1-.21.05-.4-.03-.56-.08-.16-.71-1.71-.98-2.34-.26-.62-.52-.53-.71-.54h-.61c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.65 0 1.56 1.14 3.07 1.3 3.28.16.21 2.24 3.42 5.43 4.8.76.33 1.35.52 1.81.67.76.24 1.45.21 2 .13.61-.09 1.88-.77 2.14-1.51.27-.74.27-1.38.19-1.51-.08-.13-.29-.21-.61-.37Z"
      />
    </svg>
  );
}

/** Floating "chat with us" button, bottom-right on every storefront page. */
export function WhatsAppButton() {
  const t = useT();
  const message = t("Hi CFJ, I have a question about a jersey.");
  return (
    <a
      className="whatsapp-float"
      href={shopWhatsappLink(message)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("Chat with us on WhatsApp")}
    >
      <WhatsAppIcon />
      <span className="whatsapp-float-label">{t("Chat with us")}</span>
    </a>
  );
}
