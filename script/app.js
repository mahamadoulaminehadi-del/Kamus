/* ============================================================================
   Ƙamus — moteur de recherche / affichage du dictionnaire
   ----------------------------------------------------------------------------
   Ce script NE MODIFIE PAS la page : il réutilise les éléments déjà présents
   dans index.html (#searchInput, #searchGo, #chips, #entryCard, #demoHint)
   et les classes CSS déjà définies (.entry-card, .entry-top, .entry-word,
   .entry-ipa, .entry-pos, .entry-fr, .entry-ex, .entry-see, .chip ...).

   Il remplace simplement le petit objet "entries" de démonstration par les
   vraies données (tranche_1.json, tranche_2.json, tranche_3_4.json) et sait
   afficher la structure complète de chaque entrée, même complexe :
   plusieurs articles (prononciations/catégories différentes), plusieurs sens
   par article, synonymes, antonymes, renvois (en hyperliens cliquables) et
   exemples hausa/français.

   -> Pour l'utiliser : remplacer le <script> de démo (celui qui définit
      "const entries = {...}") par :
          <script src="dictionnaire-app.js" defer></script>
      Les 3 fichiers JSON doivent être accessibles au même niveau que la page
      (adapter JSON_FILES ci-dessous si besoin).
   ========================================================================= */

(function () {
  "use strict";

  // ---------------------------------------------------------------------
  // 1) Quelques classes CSS supplémentaires, injectées en JS pour pouvoir
  //    afficher la complexité des entrées (plusieurs sens, synonymes,
  //    antonymes...) sans toucher au fichier HTML/CSS d'origine.
  //    Elles réutilisent les variables de couleur déjà définies (--gold,
  //    --gold-light, --muted-light...) pour rester dans le style du site.
  // ---------------------------------------------------------------------
  const style = document.createElement("style");
  style.textContent = `
    .entry-article{ padding-top:22px; margin-top:22px; border-top:5px solid rgba(255,255,255,0.12); }
    .entry-article:first-child{ padding-top:0; margin-top:0; border-top:none; }
    .entry-sens{ margin-top:14px; }
    .entry-sens + .entry-sens{ margin-top:18px; padding-top:18px; }
    .entry-sens-head{ display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
    .entry-sens-num{
      font-family:'JetBrains Mono',monospace; font-size:11px; color:var(--indigo-950);
      background:var(--gold-light); width:20px; height:20px; border-radius:50%;
      display:flex; align-items:center; justify-content:center; flex:none;
    }
    .entry-domaine{
      font-family:'JetBrains Mono',monospace; font-size:11px; letter-spacing:.04em;
      text-transform:uppercase; color:var(--gold-light);
    }
    .entry-registre{ font-size:11px; color:var(--muted-light); font-style:italic; }
    .entry-meta-line{ margin-top:8px; font-size:13.5px; color:var(--muted-light); }
    .entry-meta-line b{ color:var(--muted-light); font-weight:600; }
    .entry-meta-line a{
      color:var(--gold-light); text-decoration:underline; text-underline-offset:3px; cursor:pointer;
    }
    .entry-no-result{ color:var(--muted-light); font-size:13.5px; }
  `;
  document.head.appendChild(style);

  // ---------------------------------------------------------------------
  // 2) Récupération des éléments déjà présents dans la page
  // ---------------------------------------------------------------------
  const chipsEl = document.getElementById("chips");
  const input = document.getElementById("searchInput");
  const card = document.getElementById("entryCard");
  const hint = document.getElementById("demoHint");

  if (!input || !card) return; // sécurité : page incompatible

  // Dictionnaire final : clé = mot en minuscule, valeur = objet entrée complet
  const dictionnaire = new Map();

  // Index secondaire : mot "normalisé" -> liste des vraies clés correspondantes.
  // Sert à retrouver un mot même si l'utilisateur tape la lettre de base au
  // lieu de la lettre à crochet (ɓ, ɗ, ƙ, ƴ).
  const indexNormalise = new Map();

  // ---------------------------------------------------------------------
  // Normalisation et échappement de la saisie utilisateur
  // ---------------------------------------------------------------------

  // Lettres hausa "à crochet" ramenées à leur équivalent latin de base, pour
  // que la recherche fonctionne même si l'utilisateur ne peut pas taper ces
  // caractères spéciaux sur son clavier.
  const LETTRES_EQUIVALENTES = { ɓ: "b", ɗ: "d", ƙ: "k", ƴ: "y" };

  // Normalise une chaîne pour la comparaison : minuscules + lettres à crochet
  // remplacées par leur équivalent de base. Utilisée à la fois sur la saisie
  // de l'utilisateur et sur les mots du dictionnaire, afin que "b" retrouve
  // aussi bien "balle" que "ɓalle".
  function normaliserTexte(texte) {
    return (texte || "")
      .toLowerCase()
      .split("")
      .map((car) => LETTRES_EQUIVALENTES[car] || car)
      .join("")
      .trim();
  }

  // Échappe les caractères spéciaux d'une chaîne afin qu'elle puisse être
  // utilisée sans risque à l'intérieur d'une expression régulière : sans
  // cela, une saisie contenant "(", ")", ".", "*", etc. (fréquents dans les
  // annotations du dictionnaire, ex. "ƙa'ida") ferait planter new RegExp().
  function echapperRegExp(texte) {
    return texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Construit/rafraîchit l'index normalisé à partir du dictionnaire chargé.
  function construireIndexNormalise() {
    indexNormalise.clear();
    dictionnaire.forEach((_, cle) => {
      const norm = normaliserTexte(cle);
      if (!indexNormalise.has(norm)) indexNormalise.set(norm, []);
      indexNormalise.get(norm).push(cle);
    });
  }

  // ---------------------------------------------------------------------
  // 3) Chargement des 3 fichiers JSON et fusion dans "dictionnaire"
  //
  //    BOGUE CORRIGÉ : si la page est ouverte directement depuis le disque
  //    (double-clic sur index.html -> adresse en "file://..."), les
  //    navigateurs interdisent par sécurité le fetch() de fichiers locaux
  //    (erreur CORS silencieuse en console). Dans ce cas on prévient
  //    clairement l'utilisateur au lieu d'échouer sans explication.
  // ---------------------------------------------------------------------
  const JSON_FILES = ["./data/data1.json", "./data/data2.json", "./data/data3.json"];

  if (location.protocol === "file:") {
    hint.textContent =
      "Pour charger le dictionnaire, ouvrez cette page via un serveur local " +
      "(ex. lancez « python3 -m http.server » dans ce dossier puis ouvrez " +
      "http://localhost:8000), et non en double-cliquant sur le fichier.";
  } else {
    // AMÉLIORATION : chaque fichier est vérifié individuellement (response.ok)
    // pour pouvoir dire EXACTEMENT lequel est introuvable (404) plutôt que
    // d'afficher un message générique quand un seul des 3 fichiers manque.
    Promise.all(
      JSON_FILES.map((f) =>
        fetch(f).then((r) => {
          if (!r.ok) throw new Error(f + " (statut HTTP " + r.status + ")");
          return r.json();
        })
      )
    )
      .then((tranches) => {
        tranches.flat().forEach((entree) => {
          // Sécurité : on ignore toute entrée mal formée (sans mot ou sans article)
          if (entree && entree.mot && Array.isArray(entree.articles)) {
            dictionnaire.set(entree.mot.toLowerCase(), entree);
          }
        });
        construireIndexNormalise();
        initChips();
        hint.textContent =
          "Essayez « " + [...dictionnaire.keys()].slice(0, 3).join(" », « ") + " » pour commencer.";
      })
      .catch((err) => {
        console.error("Erreur de chargement du dictionnaire :", err);
        hint.textContent =
          "Fichier introuvable : " + err.message + ". Vérifiez qu'il se trouve " +
          "bien dans le même dossier que index.html.";
      });
  }

  // Affiche quelques mots cliquables au-dessus de la barre de recherche
  function initChips() {
    if (!chipsEl) return;
    chipsEl.innerHTML = "";
    [...dictionnaire.keys()].slice(0, 6).forEach((mot) => {
      const c = document.createElement("button");
      c.className = "chip";
      c.type = "button";
      c.textContent = mot;
      c.addEventListener("click", () => {
        input.value = mot;
        renderEntry(mot);
      });
      chipsEl.appendChild(c);
    });
  }

  // ---------------------------------------------------------------------
  // 4) Filtrage par entrée : propose les mots qui commencent par la saisie
  //    (mis à jour à chaque frappe, sans toucher à la liste de chips fixe)
  // ---------------------------------------------------------------------
  function filtrerEntrees(saisie) {
    const q = normaliserTexte(saisie);
    if (!q) return [];
    // La saisie est échappée avant d'être insérée dans l'expression régulière
    // (sécurité : évite tout crash si elle contient des caractères spéciaux).
    const motif = new RegExp("^" + echapperRegExp(q));
    // On compare la forme normalisée de chaque mot : "k" retrouve ainsi
    // aussi bien "kasa" que "ƙasa".
    return [...dictionnaire.keys()]
      .filter((mot) => motif.test(normaliserTexte(mot)))
      .slice(0, 8);
  }

  // Nettoie un renvoi/synonyme du type "tantabara (fam.)" -> "tantabara"
  // pour pouvoir le relier à sa vraie entrée dans le dictionnaire.
  function motDeBase(texte) {
    return texte.replace(/\s*\(.*?\)\s*$/, "").trim();
  }

  // Transforme une liste de mots (synonymes, antonymes, renvois...) en HTML.
  // Chaque mot devient un lien cliquable qui relance une recherche sur ce mot
  // (même s'il n'est pas encore présent dans les tranches chargées : dans ce
  // cas renderEntry affichera simplement "aucune entrée" au clic).
  function listeDeLiens(mots) {
    if (!mots || mots.length === 0) return null;
    return mots
      .map((m) => {
        const base = motDeBase(m).toLowerCase();
        return dictionnaire.has(base)
          ? `<a data-word="${base}">${m}</a>`
          : `<span>${m}</span>`;
      })
      .join(", ");
  }

  // ---------------------------------------------------------------------
  // 5) Construction du HTML d'un exemple hausa / français
  // ---------------------------------------------------------------------
  function htmlExemples(exemples) {
    if (!exemples || exemples.length === 0) return "";
    return exemples
      .map(
        (ex) => `
        <div class="entry-ex">
          <div class="h">« ${ex.hausa} »</div>
          <div>${ex.francais}</div>
        </div>`
      )
      .join("");
  }

  // ---------------------------------------------------------------------
  // 6) Construction du HTML d'un "sens" (une définition, avec son domaine,
  //    son registre, ses synonymes/antonymes/renvois et ses exemples)
  // ---------------------------------------------------------------------
  function htmlSens(sens, index) {
    const syn = listeDeLiens(sens.synonymes);
    const ant = listeDeLiens(sens.antonymes);
    const renv = listeDeLiens(sens.renvois);

    return `
      <div class="entry-sens">
        <div class="entry-sens-head">
          <span class="entry-sens-num">${index + 1}</span>
          ${sens.domaine ? `<span class="entry-domaine">${sens.domaine}</span>` : ""}
          ${sens.registre ? `<span class="entry-registre">${sens.registre}</span>` : ""}
        </div>
        <div class="entry-fr" style="margin-top:8px; font-size:17px;">${sens.definition}</div>
        ${syn ? `<div class="entry-meta-line"><b>Synonymes :</b> ${syn}</div>` : ""}
        ${ant ? `<div class="entry-meta-line"><b>Antonymes :</b> ${ant}</div>` : ""}
        ${renv ? `<div class="entry-meta-line"><b>Renvois :</b> ${renv}</div>` : ""}
        ${htmlExemples(sens.exemples)}
      </div>`;
  }

  // Libellés lisibles pour les sous-champs de "degre_verbal"
  // (grades verbaux et formes réitératives/statif de la grammaire hausa).
  const LIBELLES_DEGRE_VERBAL = {
    d2: "Grade 2",
    d3: "Grade 3",
    d4: "Grade 4",
    d5: "Grade 5",
    d6: "Grade 6",
    d7: "Grade 7",
    statif: "Statif",
    reit: "Réitératif",
    reit_1: "Réitératif 1",
    reit_2: "Réitératif 2",
    reit_3: "Réitératif 3",
  };

  // Construit la ligne "Degrés verbaux : Grade 7 : abkuwa · Réitératif 2 : a'abkawa"
  function htmlDegreVerbal(degres) {
    if (!degres) return "";
    const lignes = Object.keys(degres)
      .filter((cle) => degres[cle])
      .map((cle) => `${LIBELLES_DEGRE_VERBAL[cle] || cle} : ${degres[cle]}`);
    return lignes.length
      ? `<div class="entry-meta-line"><b>Degrés verbaux :</b> ${lignes.join(" · ")}</div>`
      : "";
  }

  // Construit les lignes grammaticales d'un article : pluriel, féminin,
  // variantes et étymologie (tous optionnels, absents selon les mots).
  function htmlInfosGrammaticales(article) {
    const pluriel = listeDeLiens(article.pluriel);
    const feminin = article.feminin ? listeDeLiens([article.feminin]) : null;
    const variantes = listeDeLiens(article.variantes);
    const etymologie =
      article.etymologie && article.etymologie.length ? article.etymologie.join(" ; ") : null;

    return `
      ${pluriel ? `<div class="entry-meta-line"><b>Pluriel :</b> ${pluriel}</div>` : ""}
      ${feminin ? `<div class="entry-meta-line"><b>Féminin :</b> ${feminin}</div>` : ""}
      ${variantes ? `<div class="entry-meta-line"><b>Variantes :</b> ${variantes}</div>` : ""}
      ${etymologie ? `<div class="entry-meta-line"><b>Étymologie :</b> ${etymologie}</div>` : ""}
      ${htmlDegreVerbal(article.degre_verbal)}
    `;
  }

  // ---------------------------------------------------------------------
  // 7) Construction du HTML d'un article (une prononciation + catégorie,
  //    pouvant contenir plusieurs sens)
  // ---------------------------------------------------------------------
  function htmlArticle(article, mot) {
    return `
      <div class="entry-article">
        <div class="entry-top">
          <span class="entry-word">${mot}</span>
          ${article.phonetique ? `<span class="entry-ipa">[ ${article.phonetique} ]</span>` : ""}
          ${article.categorie ? `<span class="entry-pos">${article.categorie}</span>` : ""}
        </div>
        ${htmlInfosGrammaticales(article)}
        ${article.sens.map((s, i) => htmlSens(s, i)).join("")}
      </div>`;
  }

  // ---------------------------------------------------------------------
  // 8) Affichage complet d'une entrée (un mot peut avoir plusieurs articles)
  // ---------------------------------------------------------------------
  function renderEntry(raw) {
    const mot = (raw || "").trim().toLowerCase();
    let donnees = dictionnaire.get(mot);

    // Si aucune correspondance exacte, on retente avec la forme normalisée
    // (permet de retrouver "ɗaki" même si l'utilisateur a tapé "daki").
    if (!donnees) {
      const correspondances = indexNormalise.get(normaliserTexte(mot));
      if (correspondances && correspondances.length) {
        donnees = dictionnaire.get(correspondances[0]);
      }
    }

    if (!donnees) {
      card.classList.remove("show");
      hint.style.display = "block";
      hint.textContent = mot
        ? "Aucune entrée pour « " + raw + " » dans le dictionnaire."
        : "Tapez un mot pour commencer.";
      return;
    }

    hint.style.display = "none";
    card.innerHTML = donnees.articles
      .map((article) => htmlArticle(article, donnees.mot))
      .join("");
    card.classList.add("show");

    // Rend chaque renvoi/synonyme/antonyme cliquable : clic -> recherche ce mot
    card.querySelectorAll("[data-word]").forEach((a) => {
      a.addEventListener("click", () => {
        input.value = a.dataset.word;
        renderEntry(a.dataset.word);
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  }

  // ---------------------------------------------------------------------
  // 9) Branchement sur la barre de recherche existante
  // ---------------------------------------------------------------------
  const searchGoBtn = document.getElementById("searchGo");
  if (searchGoBtn) searchGoBtn.addEventListener("click", () => renderEntry(input.value));

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") renderEntry(input.value);
  });

  // Filtrage en direct pendant la frappe : propose des suggestions dans les
  // "chips" tant que l'utilisateur n'a pas validé une entrée exacte.
  // BOGUE CORRIGÉ : si le champ est vidé, on réaffiche la liste de chips par
  // défaut au lieu de laisser les anciennes suggestions figées à l'écran.
  input.addEventListener("input", () => {
    if (!chipsEl) return;
    const suggestions = filtrerEntrees(input.value);
    if (suggestions.length === 0) {
      initChips();
      return;
    }
    chipsEl.innerHTML = "";
    suggestions.forEach((mot) => {
      const c = document.createElement("button");
      c.className = "chip";
      c.type = "button";
      c.textContent = mot;
      c.addEventListener("click", () => {
        input.value = mot;
        renderEntry(mot);
      });
      chipsEl.appendChild(c);
    });
  });
})();
