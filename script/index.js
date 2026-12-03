const entries = {};

    const chipsEl = document.getElementById("chips");
    const input = document.getElementById("searchInput");
    const card = document.getElementById("entryCard");
    const hint = document.getElementById("demoHint");

    Object.keys(entries).slice(0, 6).forEach(w => {
      const c = document.createElement("button");
      c.className = "chip";
      c.type = "button";
      c.textContent = w;
      c.addEventListener("click", () => { input.value = w; renderEntry(w); });
      chipsEl.appendChild(c);
    });

    function renderEntry(raw) {
      const word = (raw || "").trim().toLowerCase();
      const data = entries[word];
      if (!data) {
        card.classList.remove("show");
        hint.style.display = "block";
        hint.textContent = word
          ? "Aucune entrée pour « " + raw + "  » dans cet aperçu — essayez « ruwa » ou « gida »."
          : "Essayez « ruwa », « littafi » ou « ƙauna » pour commencer.";
        return;
      }
      hint.style.display = "none";
      card.innerHTML = `
      <div class="entry-top">
        <span class="entry-word">${word}</span>
        <span class="entry-ipa">${data.ipa}</span>
        <span class="entry-pos">${data.pos}</span>
      </div>
      <div class="entry-fr">${data.fr}</div>
      <div class="entry-ex">
        <div class="h">« ${data.ex_h} »</div>
        <div>${data.ex_f}</div>
      </div>
      <div class="entry-see">Voir aussi :
        ${data.see.map(w => `<a data-word="${w}">${w}</a>`).join("&nbsp;&nbsp;")}
      </div>
    `;
      card.classList.add("show");
      card.querySelectorAll(".entry-see a").forEach(a => {
        a.addEventListener("click", () => {
          input.value = a.dataset.word;
          renderEntry(a.dataset.word);
          card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      });
    }

    document.getElementById("searchGo").addEventListener("click", () => renderEntry(input.value));
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") renderEntry(input.value); });

    // ---- header solid on scroll ----
    const headerEl = document.getElementById("siteHeader");
    window.addEventListener("scroll", () => {
      headerEl.classList.toggle("scrolled", window.scrollY > 40);
    }, { passive: true });

    // ---- scroll reveal ----
    const io = new IntersectionObserver((entriesList) => {
      entriesList.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.15 });
    document.querySelectorAll(".reveal").forEach(el => io.observe(el));