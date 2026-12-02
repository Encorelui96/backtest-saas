/**
 * The product's accounts, linked from the footer and from « Mon compte ». `background` and `textShadow` are each
 * network's own colours, for the buttons of « Mon compte ».
 */
export const SOCIAL_LINKS: { href: string; label: string; background: string; textShadow?: string }[] = [
  { href: "https://x.com/backtestlab1", label: "X", background: "#000000" },
  { href: "https://www.instagram.com/backtestlab.fr", label: "Instagram", background: "linear-gradient(45deg, #f58529, #dd2a7b, #8134af, #515bd4)" },
  { href: "https://www.tiktok.com/@backtestlab7", label: "TikTok", background: "#000000", textShadow: "-1px -1px 0 #25f4ee, 1px 1px 0 #fe2c55" },
  { href: "https://www.youtube.com/@BackTestLab_off", label: "YouTube", background: "#ff0000" },
];
