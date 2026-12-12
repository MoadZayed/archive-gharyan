try {
  const pathname = location.pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
  document.getElementById("gita-robots-meta")?.setAttribute("content", ["/", "/privacy"].includes(pathname) ? "index, follow" : "noindex, nofollow");
  document.documentElement.dataset.gender = localStorage.getItem("gita-gender") || "male";
  document.documentElement.dataset.mode = localStorage.getItem("gita-mode-v2") || "light";
} catch {}
