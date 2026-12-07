/**
 * GreenMobility — js/ui.js
 * Composants d'interface partagés par les 5 pages. Aucune donnée métier ici.
 *
 *  1. Création d'éléments (textContent uniquement, jamais innerHTML), avatars,
 *     photo de profil et téléchargement d'un fichier généré dans le navigateur
 *  2. En-tête : menu burger, ombre au défilement, focus des ancres
 *  3. Modales (élément <dialog> natif) et modale de confirmation
 *  4. Messages temporaires (toasts) et annonces pour lecteurs d'écran
 *  5. Liste déroulante accessible (motif « bouton + listbox »)
 *  6. Champs : stepper, bloc repliable, curseur, état d'enregistrement
 *  7. Validation des formulaires (messages sous les champs, résumé des erreurs)
 *  8. Éléments métier partagés : badges, carte de trajet, fiche détaillée,
 *     listes de villes, paramètres d'URL, action mise en avant selon le rôle du profil
 *  9. Initialisation automatique (données de démonstration comprises)
 */
"use strict";

/* ==========================================================================
   1. Création d'éléments
   ========================================================================== */

/**
 * Crée un élément HTML. Le texte est toujours inséré avec textContent :
 * une donnée saisie par l'utilisateur n'est jamais interprétée comme du HTML.
 * @param {string} balise - Nom de la balise (ex. "li").
 * @param {Object} [options]
 * @param {string} [options.classe] - Classes CSS séparées par des espaces.
 * @param {string|number} [options.texte] - Texte de l'élément.
 * @param {Object<string, string|number|boolean|null>} [options.attributs] - Attributs ;
 *   true crée un attribut booléen, false ou null l'ignore.
 * @param {Object<string, string>} [options.dataset] - Attributs data-*.
 * @param {Array<Node|string|null|false>|Node|string} [enfants] - Enfants ajoutés dans l'ordre.
 * @returns {HTMLElement}
 */
function creerElement(balise, options = {}, enfants = []) {
  const element = document.createElement(balise);
  const { classe, texte, attributs, dataset } = options;

  if (classe) {
    element.className = classe;
  }
  if (texte !== undefined && texte !== null) {
    element.textContent = String(texte);
  }
  if (attributs) {
    for (const [nom, valeur] of Object.entries(attributs)) {
      if (valeur === false || valeur === null || valeur === undefined) {
        continue;
      }
      element.setAttribute(nom, valeur === true ? "" : String(valeur));
    }
  }
  if (dataset) {
    Object.assign(element.dataset, dataset);
  }
  for (const enfant of [].concat(enfants)) {
    if (enfant !== null && enfant !== undefined && enfant !== false) {
      element.append(enfant);
    }
  }
  return element;
}

/**
 * Crée une icône décorative, ignorée par les lecteurs d'écran.
 * @param {string} nom - Nom de l'icône (ex. "loupe", voir components.css).
 * @param {string} [classeSupplementaire] - Classe ajoutée à l'icône.
 * @returns {HTMLSpanElement}
 */
function icone(nom, classeSupplementaire = "") {
  const classes = ["icone", `icone--${nom}`, classeSupplementaire].filter(Boolean).join(" ");
  return creerElement("span", { classe: classes, attributs: { "aria-hidden": "true" } });
}

/**
 * Crée un texte lu par les lecteurs d'écran mais masqué à l'écran.
 * @param {string} texte
 * @returns {HTMLSpanElement}
 */
function texteMasque(texte) {
  return creerElement("span", { classe: "visuellement-masque", texte });
}

/** Délai avant de libérer la mémoire d'un fichier téléchargé, en ms. */
const DELAI_LIBERATION_FICHIER_MS = 10000;

/**
 * Fait télécharger un fichier construit dans le navigateur : rien n'est envoyé
 * sur internet. Fonctionne aussi en file://, le lien pointant vers une URL blob: locale.
 * @param {string} nomFichier - Nom proposé à l'enregistrement.
 * @param {string} contenu
 * @param {string} typeMime - Ex. "application/json;charset=utf-8".
 * @returns {boolean} false si le navigateur ne permet pas de créer le fichier.
 */
function telechargerFichier(nomFichier, contenu, typeMime) {
  let url;
  try {
    url = URL.createObjectURL(new Blob([contenu], { type: typeMime }));
  } catch (erreur) {
    return false;
  }
  const lien = creerElement("a", { attributs: { href: url, download: nomFichier, hidden: true } });
  document.body.append(lien);
  lien.click();
  lien.remove();
  // Le navigateur lit le fichier de façon asynchrone : la mémoire est libérée un peu plus tard.
  window.setTimeout(() => URL.revokeObjectURL(url), DELAI_LIBERATION_FICHIER_MS);
  return true;
}

/**
 * Remplit un avatar : la photo de profil si elle existe, sinon les initiales.
 * L'avatar est décoratif (aria-hidden) : le nom est toujours écrit à côté.
 * @param {HTMLElement} avatar
 * @param {string} nom
 * @param {string|null} [photo] - Image en data URL (data:image/…).
 */
function remplirAvatar(avatar, nom, photo = null) {
  avatar.classList.toggle("avatar--photo", Boolean(photo));
  if (photo) {
    avatar.replaceChildren(creerElement("img", { classe: "avatar__photo", attributs: { src: photo, alt: "", decoding: "async" } }));
  } else {
    avatar.textContent = initiales(nom);
  }
}

/**
 * @param {string} nom
 * @param {string|null} [photo]
 * @returns {HTMLSpanElement} Avatar décoratif.
 */
function creerAvatar(nom, photo = null) {
  const avatar = creerElement("span", { classe: "avatar", attributs: { "aria-hidden": "true" } });
  remplirAvatar(avatar, nom, photo);
  return avatar;
}

/** Photo de profil : formats acceptés, poids maximal du fichier, taille enregistrée. */
const PHOTO_PROFIL = Object.freeze({
  types: Object.freeze(["image/jpeg", "image/png", "image/webp"]),
  poidsMaxOctets: 5 * 1024 * 1024,
  cotePixels: 256,
  qualiteJpeg: 0.85,
});

/**
 * Prépare une photo de profil dans le navigateur : recadrage carré centré,
 * réduction à 256 × 256 px et conversion en JPEG (environ 20 Ko), pour tenir
 * dans LocalStorage. Rien n'est envoyé sur internet.
 * @param {File} fichier
 * @returns {Promise<{ok: true, photo: string} | {ok: false, message: string}>}
 */
function preparerPhotoProfil(fichier) {
  if (!PHOTO_PROFIL.types.includes(fichier.type)) {
    return Promise.resolve({ ok: false, message: "Choisissez une image JPEG, PNG ou WebP." });
  }
  if (fichier.size > PHOTO_PROFIL.poidsMaxOctets) {
    return Promise.resolve({ ok: false, message: "Cette image dépasse 5 Mo : choisissez une image plus légère." });
  }
  return new Promise((resoudre) => {
    const url = URL.createObjectURL(fichier);
    const image = new Image();
    image.addEventListener("load", () => {
      URL.revokeObjectURL(url);
      const largeur = image.naturalWidth;
      const hauteur = image.naturalHeight;
      const cote = Math.min(largeur, hauteur);
      const taille = PHOTO_PROFIL.cotePixels;
      const toile = document.createElement("canvas");
      toile.width = taille;
      toile.height = taille;
      const contexte = toile.getContext("2d");
      // Fond blanc : les zones transparentes d'un PNG ne deviennent pas noires en JPEG.
      contexte.fillStyle = "#ffffff";
      contexte.fillRect(0, 0, taille, taille);
      contexte.imageSmoothingQuality = "high";
      contexte.drawImage(image, (largeur - cote) / 2, (hauteur - cote) / 2, cote, cote, 0, 0, taille, taille);
      try {
        resoudre({ ok: true, photo: toile.toDataURL("image/jpeg", PHOTO_PROFIL.qualiteJpeg) });
      } catch (erreur) {
        resoudre({ ok: false, message: "Votre navigateur n'a pas pu préparer cette image. Essayez avec une autre photo." });
      }
    });
    image.addEventListener("error", () => {
      URL.revokeObjectURL(url);
      resoudre({ ok: false, message: "Ce fichier n'est pas une image lisible. Choisissez une image JPEG, PNG ou WebP." });
    });
    image.src = url;
  });
}

/* ==========================================================================
   2. En-tête
   ========================================================================== */

/** Largeur à partir de laquelle le menu est toujours visible (voir layout.css). */
const MEDIA_MENU_HORIZONTAL = "(min-width: 768px)";

/**
 * Active l'en-tête : ombre au défilement et menu burger sur mobile
 * (fermeture par Échap, clic extérieur, choix d'un lien, sortie du focus
 * ou passage en affichage tablette).
 */
function initialiserEntete() {
  const entete = document.querySelector("[data-entete]");
  if (!entete) {
    return;
  }

  const actualiserOmbre = () => entete.classList.toggle("entete--defile", window.scrollY > 4);
  actualiserOmbre();
  window.addEventListener("scroll", actualiserOmbre, { passive: true });

  const nav = entete.querySelector(".nav");
  const burger = entete.querySelector(".nav__burger");
  const menu = burger ? document.getElementById(burger.getAttribute("aria-controls")) : null;
  if (!nav || !burger || !menu) {
    return;
  }

  const estOuvert = () => burger.getAttribute("aria-expanded") === "true";

  /**
   * @param {boolean} ouvrir
   * @param {boolean} [rendreFocus] - Replace le focus sur le bouton burger.
   */
  const basculerMenu = (ouvrir, rendreFocus = false) => {
    burger.setAttribute("aria-expanded", String(ouvrir));
    nav.classList.toggle("nav--ouvert", ouvrir);
    if (!ouvrir && rendreFocus) {
      burger.focus();
    }
  };

  burger.addEventListener("click", () => basculerMenu(!estOuvert()));

  document.addEventListener("keydown", (evenement) => {
    if (evenement.key === "Escape" && estOuvert()) {
      basculerMenu(false, true);
    }
  });

  document.addEventListener("click", (evenement) => {
    if (estOuvert() && !nav.contains(evenement.target)) {
      basculerMenu(false);
    }
  });

  menu.addEventListener("click", (evenement) => {
    if (evenement.target.closest("a")) {
      basculerMenu(false);
    }
  });

  nav.addEventListener("focusout", (evenement) => {
    if (estOuvert() && evenement.relatedTarget && !nav.contains(evenement.relatedTarget)) {
      basculerMenu(false);
    }
  });

  window.matchMedia(MEDIA_MENU_HORIZONTAL).addEventListener("change", (evenement) => {
    if (evenement.matches) {
      basculerMenu(false);
    }
  });
}

/**
 * Après un clic sur un lien interne (#section, #champ…), place le focus sur
 * la cible lorsqu'elle peut le recevoir : le clavier reprend au bon endroit.
 * Le défilement reste celui du navigateur (scroll-padding sous l'en-tête).
 */
function initialiserAncres() {
  document.addEventListener("click", (evenement) => {
    const lien = evenement.target.closest('a[href^="#"]');
    const href = lien ? lien.getAttribute("href") : "";
    if (href.length < 2) {
      return;
    }
    const cible = document.getElementById(decodeURIComponent(href.slice(1)));
    if (cible && cible.matches("input, select, textarea, button, a[href], [tabindex]")) {
      cible.focus({ preventScroll: true });
    }
  });
}

/* ==========================================================================
   3. Modales
   ========================================================================== */

/** Élément qui avait le focus avant l'ouverture de chaque modale. */
const declencheursModales = new WeakMap();
/** Modales dont les écouteurs sont déjà installés. */
const modalesPreparees = new WeakSet();

/**
 * Installe les comportements communs d'une modale : fermeture par Échap
 * (natif), par un bouton [data-fermer-modale] ou par un clic sur le fond,
 * puis déblocage du défilement et retour du focus au déclencheur.
 * @param {HTMLDialogElement} dialogue
 */
function preparerModale(dialogue) {
  if (modalesPreparees.has(dialogue)) {
    return;
  }
  modalesPreparees.add(dialogue);

  // Le clic ferme la modale seulement s'il commence et finit sur le fond.
  let appuiSurFond = false;
  dialogue.addEventListener("pointerdown", (evenement) => {
    appuiSurFond = evenement.target === dialogue;
  });

  dialogue.addEventListener("click", (evenement) => {
    if (evenement.target === dialogue && appuiSurFond) {
      fermerModale(dialogue);
    }
    appuiSurFond = false;
    if (evenement.target.closest("[data-fermer-modale]")) {
      fermerModale(dialogue);
    }
  });

  dialogue.addEventListener("close", () => {
    if (!document.querySelector("dialog[open]")) {
      document.body.classList.remove("defilement-bloque");
    }
    const declencheur = declencheursModales.get(dialogue);
    declencheursModales.delete(dialogue);
    if (declencheur && declencheur.isConnected) {
      declencheur.focus();
    }
  });
}

/**
 * Ouvre une modale et bloque le défilement de la page.
 * @param {HTMLDialogElement} dialogue
 * @param {HTMLElement|null} [declencheur] - Élément qui reprendra le focus à la fermeture.
 */
function ouvrirModale(dialogue, declencheur = document.activeElement) {
  if (!dialogue || dialogue.open) {
    return;
  }
  preparerModale(dialogue);
  declencheursModales.set(dialogue, declencheur instanceof HTMLElement ? declencheur : null);
  dialogue.showModal();
  document.body.classList.add("defilement-bloque");
}

/**
 * Ferme une modale ouverte.
 * @param {HTMLDialogElement} dialogue
 * @param {string} [valeurRetour] - Valeur placée dans dialogue.returnValue.
 */
function fermerModale(dialogue, valeurRetour) {
  if (dialogue && dialogue.open) {
    dialogue.close(valeurRetour);
  }
}

/** Éléments de la modale de confirmation, créée au premier besoin. */
let modaleConfirmation = null;

/**
 * Construit la modale de confirmation réutilisée par confirmer().
 * @returns {{dialogue: HTMLDialogElement, pictogramme: HTMLElement, titre: HTMLElement,
 *   message: HTMLElement, annuler: HTMLButtonElement, valider: HTMLButtonElement}}
 */
function creerModaleConfirmation() {
  const pictogramme = creerElement("span", { classe: "modale__pictogramme" });
  const titre = creerElement("h2", { classe: "modale__titre", attributs: { id: "gm-confirmation-titre" } });
  const message = creerElement("p", { classe: "modale__message", attributs: { id: "gm-confirmation-message" } });
  const annuler = creerElement("button", { classe: "btn btn--secondaire", attributs: { type: "button", autofocus: true } });
  const valider = creerElement("button", { classe: "btn btn--primaire", attributs: { type: "button" } });

  const dialogue = creerElement(
    "dialog",
    {
      classe: "modale modale--confirmation",
      attributs: {
        role: "alertdialog",
        "aria-labelledby": "gm-confirmation-titre",
        "aria-describedby": "gm-confirmation-message",
      },
    },
    [
      creerElement("div", { classe: "modale__corps" }, [pictogramme, titre, message]),
      creerElement("div", { classe: "modale__pied" }, [annuler, valider]),
    ]
  );

  annuler.addEventListener("click", () => fermerModale(dialogue, "annuler"));
  valider.addEventListener("click", () => fermerModale(dialogue, "confirmer"));
  document.body.append(dialogue);
  preparerModale(dialogue);

  return { dialogue, pictogramme, titre, message, annuler, valider };
}

/**
 * Demande une confirmation avant une action (annuler une réservation,
 * retirer une offre, réinitialiser la démo…). Le focus démarre sur « Annuler ».
 * @param {Object} options
 * @param {string} options.titre - Question posée.
 * @param {string} options.message - Conséquences de l'action.
 * @param {string} [options.libelleConfirmer] - Texte du bouton de validation.
 * @param {string} [options.libelleAnnuler] - Texte du bouton d'abandon.
 * @param {boolean} [options.danger] - Action destructive : bouton rouge.
 * @returns {Promise<boolean>} true si l'utilisateur confirme.
 */
function confirmer({ titre, message, libelleConfirmer = "Confirmer", libelleAnnuler = "Annuler", danger = false }) {
  if (!modaleConfirmation) {
    modaleConfirmation = creerModaleConfirmation();
  }
  const m = modaleConfirmation;
  if (m.dialogue.open) {
    return Promise.resolve(false);
  }

  m.titre.textContent = titre;
  m.message.textContent = message;
  m.annuler.textContent = libelleAnnuler;
  m.valider.textContent = libelleConfirmer;
  m.valider.className = `btn ${danger ? "btn--danger-plein" : "btn--primaire"}`;
  m.pictogramme.className = `modale__pictogramme${danger ? " modale__pictogramme--danger" : ""}`;
  m.pictogramme.replaceChildren(icone(danger ? "alerte" : "info"));
  m.dialogue.returnValue = "";

  return new Promise((resoudre) => {
    m.dialogue.addEventListener("close", () => resoudre(m.dialogue.returnValue === "confirmer"), { once: true });
    ouvrirModale(m.dialogue);
    m.annuler.focus();
  });
}

/* ==========================================================================
   4. Messages temporaires et annonces
   ========================================================================== */

const DUREE_TOAST_MS = 5000;
const TOASTS_MAX = 3;
const TYPES_TOAST = ["info", "succes", "erreur", "alerte"];

let zoneToasts = null;
let zoneAnnonces = null;

/**
 * Zone des toasts. Créée dès le chargement : une région live doit exister
 * avant que son contenu change pour être lue par les lecteurs d'écran.
 * @returns {HTMLElement}
 */
function obtenirZoneToasts() {
  if (!zoneToasts) {
    zoneToasts = creerElement("div", { classe: "toasts", attributs: { "aria-live": "polite", "aria-relevant": "additions" } });
    document.body.append(zoneToasts);
  }
  return zoneToasts;
}

/** @returns {HTMLElement} Région live invisible utilisée par annoncer(). */
function obtenirZoneAnnonces() {
  if (!zoneAnnonces) {
    zoneAnnonces = creerElement("div", { classe: "visuellement-masque", attributs: { "aria-live": "polite", "aria-atomic": "true" } });
    document.body.append(zoneAnnonces);
  }
  return zoneAnnonces;
}

/**
 * Retire un toast avec une courte animation.
 * @param {HTMLElement} toast
 */
function retirerToast(toast) {
  if (!toast.isConnected || toast.classList.contains("toast--sortie")) {
    return;
  }
  toast.classList.add("toast--sortie");
  // Filet de sécurité si l'animation est désactivée (prefers-reduced-motion).
  const minuteur = window.setTimeout(() => toast.remove(), 400);
  toast.addEventListener("animationend", () => {
    window.clearTimeout(minuteur);
    toast.remove();
  }, { once: true });
}

/**
 * Affiche un message temporaire en bas de l'écran. Il disparaît seul après
 * quelques secondes, sauf tant que la souris ou le focus est dessus.
 * @param {string} message
 * @param {Object} [options]
 * @param {"info"|"succes"|"erreur"|"alerte"} [options.type]
 * @param {string} [options.titre] - Titre en gras au-dessus du message.
 * @param {number} [options.duree] - Durée d'affichage en millisecondes (0 = jusqu'à fermeture).
 * @returns {HTMLElement} Le toast créé.
 */
function notifier(message, { type = "info", titre = "", duree = DUREE_TOAST_MS } = {}) {
  const zone = obtenirZoneToasts();
  const typeValide = TYPES_TOAST.includes(type) ? type : "info";

  const fermer = creerElement(
    "button",
    { classe: "btn btn--fantome btn--icone toast__fermer", attributs: { type: "button" } },
    [icone("fermer"), texteMasque("Fermer le message")]
  );
  const toast = creerElement("div", { classe: `toast toast--${typeValide}` }, [
    creerElement("div", { classe: "toast__contenu" }, [
      titre ? creerElement("strong", { classe: "toast__titre", texte: titre }) : null,
      creerElement("span", { texte: message }),
    ]),
    fermer,
  ]);

  let minuteur = 0;
  const programmer = () => {
    window.clearTimeout(minuteur);
    if (duree > 0) {
      minuteur = window.setTimeout(() => retirerToast(toast), duree);
    }
  };
  const suspendre = () => window.clearTimeout(minuteur);

  fermer.addEventListener("click", () => {
    suspendre();
    retirerToast(toast);
  });
  toast.addEventListener("mouseenter", suspendre);
  toast.addEventListener("mouseleave", programmer);
  toast.addEventListener("focusin", suspendre);
  toast.addEventListener("focusout", (evenement) => {
    if (!toast.contains(evenement.relatedTarget)) {
      programmer();
    }
  });

  const visibles = zone.querySelectorAll(".toast:not(.toast--sortie)");
  if (visibles.length >= TOASTS_MAX) {
    retirerToast(visibles[0]);
  }
  zone.append(toast);
  programmer();
  return toast;
}

/**
 * Fait lire un message par les lecteurs d'écran sans rien afficher
 * (nombre de résultats, valeur modifiée…).
 * @param {string} message
 */
function annoncer(message) {
  const zone = obtenirZoneAnnonces();
  zone.textContent = "";
  // Le court délai garantit la lecture même si le message est identique au précédent.
  window.setTimeout(() => {
    zone.textContent = message;
  }, 100);
}

/* ==========================================================================
   5. Liste déroulante accessible
   ========================================================================== */

/**
 * @typedef {Object} OptionListe
 * @property {string} valeur - Valeur technique (chaîne vide pour « Toutes »).
 * @property {string} libelle - Texte affiché.
 */

/**
 * @typedef {Object} ListeDeroulante
 * @property {() => string} getValeur - Valeur sélectionnée.
 * @property {(valeur: string) => void} setValeur - Sélectionne une valeur sans déclencher onChange.
 * @property {(options: OptionListe[], valeur?: string) => void} setOptions - Remplace les options.
 */

let compteurListes = 0;

/**
 * Normalise un texte pour la recherche au clavier : minuscules, sans accents.
 * @param {string} texte
 * @returns {string}
 */
function normaliserPourSaisie(texte) {
  return texte.toLocaleLowerCase("fr").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * Transforme un <div class="dropdown"> vide en liste déroulante accessible.
 * Clavier : ↑ ↓ Début Fin pour se déplacer, Entrée ou Espace pour choisir,
 * Échap pour fermer, lettres pour atteindre une option.
 * @param {HTMLElement} racine - Conteneur .dropdown (son id sert de préfixe).
 * @param {Object} config
 * @param {OptionListe[]} config.options
 * @param {string} [config.valeur] - Valeur initiale (première option par défaut).
 * @param {(valeur: string) => void} [config.onChange] - Appelée quand l'utilisateur change la valeur.
 * @param {string} [config.labelId] - Id du libellé visible (data-label-id par défaut).
 * @returns {ListeDeroulante}
 */
function creerDropdown(racine, { options = [], valeur, onChange, labelId = racine.dataset.labelId } = {}) {
  compteurListes += 1;
  const prefixe = racine.id || `liste-${compteurListes}`;

  /** @type {OptionListe[]} */
  let listeOptions = [];
  let valeurCourante = "";
  let indexActif = -1;
  let saisieRapide = "";
  let minuteurSaisie = 0;

  const texteValeur = creerElement("span", { classe: "dropdown__valeur", attributs: { id: `${prefixe}-valeur` } });
  const bouton = creerElement(
    "button",
    {
      classe: "dropdown__bouton",
      attributs: {
        type: "button",
        id: `${prefixe}-bouton`,
        "aria-haspopup": "listbox",
        "aria-expanded": "false",
        "aria-controls": `${prefixe}-liste`,
        "aria-labelledby": labelId ? `${labelId} ${prefixe}-valeur` : `${prefixe}-valeur`,
      },
    },
    [texteValeur, icone("chevron-bas", "dropdown__chevron")]
  );
  // tabindex 0 : la liste défilante reçoit le focus à l'ouverture ; fermée, elle est
  // masquée (hidden) et reste donc hors de l'ordre de tabulation.
  const liste = creerElement("ul", {
    classe: "dropdown__liste",
    attributs: { id: `${prefixe}-liste`, role: "listbox", tabindex: "0", "aria-labelledby": labelId || null, hidden: true },
  });
  racine.replaceChildren(bouton, liste);

  const estOuverte = () => !liste.hidden;
  const indexDe = (v) => listeOptions.findIndex((option) => option.valeur === v);
  const elementsOptions = () => Array.from(liste.children);

  function afficherOptions() {
    liste.replaceChildren(
      ...listeOptions.map((option, index) =>
        creerElement("li", {
          classe: "dropdown__option",
          texte: option.libelle,
          attributs: { id: `${prefixe}-option-${index}`, role: "option", "aria-selected": "false" },
        })
      )
    );
  }

  function afficherValeur() {
    const index = indexDe(valeurCourante);
    texteValeur.textContent = index >= 0 ? listeOptions[index].libelle : "";
    elementsOptions().forEach((element, i) => element.setAttribute("aria-selected", String(i === index)));
  }

  /** @param {number} index - Option mise en évidence (bornée aux options existantes). */
  function definirActif(index) {
    const elements = elementsOptions();
    indexActif = Math.min(Math.max(index, 0), elements.length - 1);
    elements.forEach((element, i) => element.classList.toggle("dropdown__option--active", i === indexActif));
    if (indexActif >= 0) {
      liste.setAttribute("aria-activedescendant", elements[indexActif].id);
      elements[indexActif].scrollIntoView({ block: "nearest" });
    } else {
      liste.removeAttribute("aria-activedescendant");
    }
  }

  function ouvrir() {
    if (estOuverte() || listeOptions.length === 0) {
      return;
    }
    liste.hidden = false;
    bouton.setAttribute("aria-expanded", "true");

    // Ouvre vers le haut si la place manque sous le bouton.
    racine.classList.remove("dropdown--haut");
    const rect = bouton.getBoundingClientRect();
    const espaceBas = window.innerHeight - rect.bottom;
    if (espaceBas < liste.offsetHeight + 16 && rect.top > espaceBas) {
      racine.classList.add("dropdown--haut");
    }

    definirActif(Math.max(indexDe(valeurCourante), 0));
    liste.focus();
  }

  /** @param {boolean} [rendreFocus] - Replace le focus sur le bouton. */
  function fermer(rendreFocus = true) {
    if (!estOuverte()) {
      return;
    }
    liste.hidden = true;
    bouton.setAttribute("aria-expanded", "false");
    liste.removeAttribute("aria-activedescendant");
    if (rendreFocus) {
      bouton.focus();
    }
  }

  /** @param {number} index - Option choisie par l'utilisateur. */
  function choisir(index) {
    const option = listeOptions[index];
    if (!option) {
      return;
    }
    const change = option.valeur !== valeurCourante;
    valeurCourante = option.valeur;
    afficherValeur();
    fermer();
    if (change && typeof onChange === "function") {
      onChange(valeurCourante);
    }
  }

  /** Atteint l'option qui commence par les lettres tapées rapidement. */
  function rechercherParSaisie(caractere) {
    window.clearTimeout(minuteurSaisie);
    saisieRapide += normaliserPourSaisie(caractere);
    minuteurSaisie = window.setTimeout(() => {
      saisieRapide = "";
    }, 600);
    const index = listeOptions.findIndex((option) => normaliserPourSaisie(option.libelle).startsWith(saisieRapide));
    if (index >= 0) {
      definirActif(index);
    }
  }

  bouton.addEventListener("click", () => (estOuverte() ? fermer() : ouvrir()));

  bouton.addEventListener("keydown", (evenement) => {
    if (evenement.key === "ArrowDown" || evenement.key === "ArrowUp") {
      evenement.preventDefault();
      ouvrir();
    }
  });

  liste.addEventListener("keydown", (evenement) => {
    const derniere = listeOptions.length - 1;
    switch (evenement.key) {
      case "ArrowDown":
        evenement.preventDefault();
        definirActif(indexActif + 1);
        break;
      case "ArrowUp":
        evenement.preventDefault();
        definirActif(indexActif - 1);
        break;
      case "Home":
        evenement.preventDefault();
        definirActif(0);
        break;
      case "End":
        evenement.preventDefault();
        definirActif(derniere);
        break;
      case "Enter":
      case " ":
        evenement.preventDefault();
        choisir(indexActif);
        break;
      case "Escape":
        evenement.preventDefault();
        evenement.stopPropagation();
        fermer();
        break;
      case "Tab":
        // Le focus revient au bouton, puis la tabulation continue normalement.
        fermer();
        break;
      default:
        if (evenement.key.length === 1 && !evenement.ctrlKey && !evenement.metaKey && !evenement.altKey) {
          rechercherParSaisie(evenement.key);
        }
    }
  });

  // Le clic sur une option ne doit pas retirer le focus de la liste.
  liste.addEventListener("mousedown", (evenement) => evenement.preventDefault());

  liste.addEventListener("click", (evenement) => {
    const element = evenement.target.closest(".dropdown__option");
    if (element) {
      choisir(elementsOptions().indexOf(element));
    }
  });

  liste.addEventListener("mousemove", (evenement) => {
    const element = evenement.target.closest(".dropdown__option");
    const index = element ? elementsOptions().indexOf(element) : -1;
    if (index >= 0 && index !== indexActif) {
      definirActif(index);
    }
  });

  // Fermeture quand le focus quitte le composant (clic extérieur compris).
  racine.addEventListener("focusout", (evenement) => {
    if (!racine.contains(evenement.relatedTarget)) {
      fermer(false);
    }
  });

  /** @type {ListeDeroulante} */
  const api = {
    getValeur: () => valeurCourante,
    setValeur(nouvelleValeur) {
      if (indexDe(String(nouvelleValeur)) >= 0) {
        valeurCourante = String(nouvelleValeur);
        afficherValeur();
      }
    },
    setOptions(nouvellesOptions, nouvelleValeur = valeurCourante) {
      listeOptions = nouvellesOptions.map((option) => ({ valeur: String(option.valeur), libelle: String(option.libelle) }));
      const index = indexDe(String(nouvelleValeur));
      valeurCourante = index >= 0 ? String(nouvelleValeur) : listeOptions.length ? listeOptions[0].valeur : "";
      afficherOptions();
      afficherValeur();
    },
  };

  api.setOptions(options, valeur);
  return api;
}

/* ==========================================================================
   6. Champs
   ========================================================================== */

/**
 * Lit les bornes d'un champ numérique.
 * @param {HTMLInputElement} saisie
 * @returns {{min: number, max: number, pas: number}}
 */
function bornesChamp(saisie) {
  const min = saisie.min === "" ? -Infinity : Number(saisie.min);
  const max = saisie.max === "" ? Infinity : Number(saisie.max);
  const pas = Number(saisie.step) > 0 ? Number(saisie.step) : 1;
  return { min, max, pas };
}

/**
 * Met à jour les boutons − et + d'un stepper selon la valeur et les bornes.
 * À appeler après un changement de min/max par le script de la page.
 * aria-disabled est préféré à disabled pour ne pas perdre le focus clavier.
 * @param {HTMLInputElement} saisie - Champ .stepper__saisie.
 */
function actualiserStepper(saisie) {
  const stepper = saisie.closest(".stepper");
  if (!stepper) {
    return;
  }
  const valeur = Number.parseFloat(saisie.value);
  const { min, max } = bornesChamp(saisie);
  stepper.querySelectorAll("[data-stepper]").forEach((bouton) => {
    let bloque = false;
    if (!Number.isNaN(valeur)) {
      bloque = bouton.dataset.stepper === "moins" ? valeur <= min : valeur >= max;
    }
    bouton.setAttribute("aria-disabled", String(bloque));
  });
}

/**
 * Active tous les steppers de la page (délégation : fonctionne aussi pour
 * les steppers ajoutés plus tard). La modification déclenche les événements
 * input et change du champ, comme une saisie au clavier.
 */
function initialiserSteppers() {
  document.addEventListener("click", (evenement) => {
    const bouton = evenement.target.closest("[data-stepper]");
    if (!bouton || bouton.getAttribute("aria-disabled") === "true") {
      return;
    }
    const saisie = document.getElementById(bouton.getAttribute("aria-controls"));
    if (!saisie) {
      return;
    }
    const { min, max, pas } = bornesChamp(saisie);
    let valeur = Number.parseFloat(saisie.value);
    if (Number.isNaN(valeur)) {
      valeur = Number.isFinite(min) ? min : 0;
    } else {
      valeur += bouton.dataset.stepper === "plus" ? pas : -pas;
    }
    valeur = Math.min(max, Math.max(min, valeur));
    saisie.value = String(valeur);
    saisie.dispatchEvent(new Event("input", { bubbles: true }));
    saisie.dispatchEvent(new Event("change", { bubbles: true }));
    actualiserStepper(saisie);

    const label = document.querySelector(`label[for="${saisie.id}"]`);
    const libelle = label ? label.textContent.replace(/\*/g, "").trim() : "";
    annoncer(libelle ? `${libelle} : ${valeur}` : String(valeur));
  });

  document.addEventListener("input", (evenement) => {
    if (evenement.target.matches(".stepper__saisie")) {
      actualiserStepper(evenement.target);
    }
  });

  document.querySelectorAll(".stepper__saisie").forEach(actualiserStepper);
}

/**
 * Active les boutons [data-basculer] : ils ouvrent ou ferment l'élément
 * indiqué par aria-controls (classe est-ouvert) et changent de libellé
 * (data-libelle-ouvert / data-libelle-ferme).
 */
function initialiserBasculeurs() {
  document.querySelectorAll("[data-basculer]").forEach((bouton) => {
    const cible = document.getElementById(bouton.getAttribute("aria-controls"));
    if (!cible) {
      return;
    }
    const appliquer = (ouvert) => {
      bouton.setAttribute("aria-expanded", String(ouvert));
      cible.classList.toggle("est-ouvert", ouvert);
      const libelle = ouvert ? bouton.dataset.libelleOuvert : bouton.dataset.libelleFerme;
      if (libelle) {
        bouton.textContent = libelle;
      }
    };
    appliquer(bouton.getAttribute("aria-expanded") === "true");
    bouton.addEventListener("click", () => appliquer(bouton.getAttribute("aria-expanded") !== "true"));
  });
}

/**
 * Colore la partie remplie d'un curseur (input range) jusqu'à sa valeur.
 * À appeler après un changement de valeur par script (réinitialisation).
 * @param {HTMLInputElement} curseur
 */
function actualiserCurseur(curseur) {
  const min = Number(curseur.min) || 0;
  const max = Number(curseur.max) || 100;
  const pourcentage = max > min ? ((Number(curseur.value) - min) / (max - min)) * 100 : 0;
  curseur.style.setProperty("--progression", `${pourcentage}%`);
}

/** Active tous les curseurs .curseur de la page. */
function initialiserCurseurs() {
  document.querySelectorAll("input.curseur").forEach((curseur) => {
    actualiserCurseur(curseur);
    curseur.addEventListener("input", () => actualiserCurseur(curseur));
  });
}

/**
 * Désactive un bouton pendant un enregistrement pour empêcher le double envoi.
 * @param {HTMLButtonElement} bouton
 * @param {boolean} actif
 */
function etatChargement(bouton, actif) {
  bouton.disabled = actif;
  bouton.classList.toggle("btn--chargement", actif);
  if (actif) {
    bouton.setAttribute("aria-busy", "true");
  } else {
    bouton.removeAttribute("aria-busy");
  }
}

/* ==========================================================================
   7. Validation des formulaires (§6.5)
   ========================================================================== */

/**
 * Affiche un message d'erreur sous un champ (bordure rouge, aria-invalid,
 * message relié par aria-describedby à l'élément #<id>-erreur).
 * @param {HTMLElement} champ
 * @param {string} message
 */
function afficherErreurChamp(champ, message) {
  champ.setAttribute("aria-invalid", "true");
  const zone = document.getElementById(`${champ.id}-erreur`);
  if (zone) {
    zone.textContent = message;
  }
}

/**
 * Efface le message d'erreur d'un champ.
 * @param {HTMLElement} champ
 */
function effacerErreurChamp(champ) {
  champ.removeAttribute("aria-invalid");
  const zone = document.getElementById(`${champ.id}-erreur`);
  if (zone) {
    zone.textContent = "";
  }
}

/**
 * @typedef {Object} RegleChamp
 * @property {HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement} champ
 * @property {string} libelle - Nom du champ dans le résumé des erreurs.
 * @property {() => string} verifier - Renvoie "" si la valeur est correcte, sinon le message.
 */

/**
 * @typedef {Object} Validateur
 * @property {(champ: HTMLElement) => string} validerChamp - Vérifie un champ et affiche son message.
 * @property {() => Array<{champ: HTMLElement, libelle: string, message: string}>} validerTout
 * @property {() => void} effacerTout
 */

/**
 * Branche la validation d'un formulaire : vérification à la sortie du champ,
 * puis à chaque frappe tant qu'une erreur est affichée, et enfin à l'envoi.
 * @param {RegleChamp[]} regles
 * @returns {Validateur}
 */
function creerValidateur(regles) {
  /** @param {RegleChamp} regle @returns {string} */
  const verifierRegle = (regle) => {
    const message = regle.verifier();
    if (message) {
      afficherErreurChamp(regle.champ, message);
    } else {
      effacerErreurChamp(regle.champ);
    }
    return message;
  };

  // Appuyer sur le bouton d'envoi fait d'abord sortir du champ. Afficher son erreur à ce
  // moment déplacerait le bouton sous le pointeur et le clic serait perdu : l'envoi
  // vérifie de toute façon tous les champs.
  const formulaire = regles.length > 0 ? regles[0].champ.form : null;
  let appuiSurEnvoi = false;
  if (formulaire) {
    document.addEventListener("pointerdown", (evenement) => {
      const bouton = evenement.target.closest('button[type="submit"], input[type="submit"]');
      appuiSurEnvoi = Boolean(bouton) && bouton.form === formulaire;
      if (appuiSurEnvoi) {
        window.addEventListener("pointerup", () => window.setTimeout(() => {
          appuiSurEnvoi = false;
        }, 0), { once: true });
      }
    }, true);
  }

  for (const regle of regles) {
    const { champ } = regle;
    champ.addEventListener("blur", () => {
      if (!appuiSurEnvoi) {
        verifierRegle(regle);
      }
    });
    champ.addEventListener(champ.tagName === "SELECT" ? "change" : "input", () => {
      if (champ.tagName === "SELECT" || champ.getAttribute("aria-invalid") === "true") {
        verifierRegle(regle);
      }
    });
  }

  return {
    validerChamp(champ) {
      const regle = regles.find((r) => r.champ === champ);
      return regle ? verifierRegle(regle) : "";
    },
    validerTout() {
      return regles
        .map((regle) => ({ champ: regle.champ, libelle: regle.libelle, message: verifierRegle(regle) }))
        .filter((resultat) => resultat.message);
    },
    effacerTout() {
      regles.forEach((regle) => effacerErreurChamp(regle.champ));
    },
  };
}

/**
 * Affiche le résumé des erreurs au-dessus d'un formulaire : nombre d'erreurs
 * et liens vers chaque champ. Un tableau vide masque le résumé.
 * @param {HTMLElement} conteneur - Alerte .alerte--erreur (role="alert").
 * @param {Array<{champ: HTMLElement, libelle: string, message: string}>} erreurs
 * @param {Node} [complement] - Contenu ajouté sous la liste (lien utile…).
 */
function afficherResumeErreurs(conteneur, erreurs, complement = null) {
  if (erreurs.length === 0) {
    conteneur.hidden = true;
    conteneur.replaceChildren();
    return;
  }
  const titre = erreurs.length === 1 ? "1 champ est à corriger" : `${erreurs.length} champs sont à corriger`;
  conteneur.replaceChildren(
    creerElement("div", { classe: "alerte__contenu" }, [
      creerElement("p", { classe: "alerte__titre", texte: titre }),
      creerElement("ul", {}, erreurs.map((erreur) =>
        creerElement("li", {}, [
          creerElement("a", { texte: erreur.libelle, attributs: { href: `#${erreur.champ.id}` } }),
          ` : ${erreur.message}`,
        ])
      )),
      complement,
    ])
  );
  conteneur.hidden = false;
}

/* ==========================================================================
   8. Éléments métier partagés
   ========================================================================== */

/**
 * Lit un paramètre de l'adresse de la page (?id=TRJ-007…).
 * @param {string} nom
 * @returns {string} Chaîne vide si absent.
 */
function lireParametreURL(nom) {
  return (new URLSearchParams(window.location.search).get(nom) || "").trim();
}

/** Remplit toutes les listes <select data-villes> avec les 8 villes. */
function remplirListesVilles() {
  document.querySelectorAll("select[data-villes]").forEach((liste) => {
    if (liste.options.length > 1) {
      return;
    }
    VILLES.forEach((ville) => liste.append(creerElement("option", { texte: ville, attributs: { value: ville } })));
  });
}

/** Libellé et couleur des statuts calculés (EF-MES-02). */
const STATUTS_TRAJET = Object.freeze({
  publie: { libelle: "Publiée", variante: "succes" },
  complet: { libelle: "Complète", variante: "alerte" },
  termine: { libelle: "Terminée", variante: "neutre" },
  retire: { libelle: "Retirée", variante: "danger" },
});

const STATUTS_RESERVATION = Object.freeze({
  "a-venir": { libelle: "À venir", variante: "info" },
  effectuee: { libelle: "Effectuée", variante: "succes" },
  annulee: { libelle: "Annulée", variante: "danger" },
});

/**
 * @param {string} texte
 * @param {"succes"|"alerte"|"neutre"|"danger"|"info"} variante
 * @returns {HTMLSpanElement}
 */
function creerBadge(texte, variante) {
  return creerElement("span", { classe: `badge badge--${variante}`, texte });
}

/**
 * Badge de disponibilité du catalogue (EF-REC-02).
 * @param {Object} trajet
 * @returns {HTMLSpanElement}
 */
function badgeDisponibilite(trajet) {
  if (trajet.placesRestantes <= 0) {
    return creerBadge("Complet", "neutre");
  }
  return trajet.placesRestantes === 1 ? creerBadge("Dernière place", "alerte") : creerBadge("Disponible", "succes");
}

/** @param {string} statut @returns {HTMLSpanElement} */
function badgeStatutTrajet(statut) {
  const s = STATUTS_TRAJET[statut];
  return creerBadge(s.libelle, s.variante);
}

/** @param {string} statut @returns {HTMLSpanElement} */
function badgeStatutReservation(statut) {
  const s = STATUTS_RESERVATION[statut];
  return creerBadge(s.libelle, s.variante);
}

/**
 * Date d'un trajet pour les cartes : « Demain · lun. 7 déc. ».
 * @param {string} iso
 * @returns {string}
 */
function libelleDateCarte(iso) {
  const relatif = jourRelatif(iso);
  const date = formaterDate(iso, "court");
  return relatif ? `${relatif} · ${date}` : date;
}

/**
 * Lien ou bouton d'action d'une carte, avec un complément lu par les lecteurs
 * d'écran pour distinguer les nombreux « Réserver » d'une même page.
 * @param {Object} options
 * @returns {HTMLElement}
 */
function actionCarte({ texte, contexte, classe, href = null, donnees = null, desactive = false }) {
  const contenu = [texte, contexte ? texteMasque(` : ${contexte}`) : null];
  if (desactive) {
    return creerElement("button", { classe: `btn ${classe} btn--petit`, attributs: { type: "button", disabled: true } }, contenu);
  }
  if (href) {
    return creerElement("a", { classe: `btn ${classe} btn--petit`, attributs: { href } }, contenu);
  }
  return creerElement("button", { classe: `btn ${classe} btn--petit`, attributs: { type: "button" }, dataset: donnees || {} }, contenu);
}

/**
 * Crée la carte d'un trajet.
 * Modes d'action :
 * - "catalogue" : Détails (data-details) + Réserver / Complet / Modifier ;
 * - "accueil" : Réserver / Complet / Modifier ;
 * - "choix" : Choisir ce trajet (page Réserver) ;
 * - "apercu" : aucune action, valeurs manquantes remplacées par des indications.
 * @param {Object} trajet - Trajet complet, ou partiel en mode "apercu".
 * @param {Object} [options]
 * @param {"catalogue"|"accueil"|"choix"|"apercu"} [options.mode]
 * @returns {HTMLElement} Élément <article>.
 */
function creerCarteTrajet(trajet, { mode = "catalogue" } = {}) {
  const apercu = mode === "apercu";
  const estMoi = trajet.auteur === "moi";
  const statut = apercu ? "publie" : statutTrajet(trajet);
  const { distance, duree, arrivee } = infosParcours(trajet);

  const depart = trajet.depart || "Ville de départ";
  const destination = trajet.destination || "Destination";
  const dateLisible = trajet.date ? libelleDateCarte(trajet.date) : "Date à choisir";
  const heure = trajet.heure || "--:--";
  const prix = Number.isFinite(trajet.prix) ? formaterMontant(trajet.prix) : "— DT";
  const nom = trajet.conducteur || "Votre nom";
  const total = Number.isFinite(trajet.placesTotal) ? trajet.placesTotal : 0;
  const restantes = Number.isFinite(trajet.placesRestantes) ? trajet.placesRestantes : total;
  const contexte = `${depart} → ${destination}, ${trajet.date ? formaterDate(trajet.date, "court") : ""} à ${heure}`;

  let infosDuree = "Durée estimée après le choix des villes";
  if (distance !== null) {
    infosDuree = `${formaterDuree(duree)} · ${formaterNombre(distance)} km`;
  }
  const heureArrivee = arrivee ? `${arrivee.heure}${arrivee.joursEnPlus ? " (+1 j)" : ""}` : "--:--";

  const etape = (h, ville, arriveeEtape) =>
    creerElement("div", { classe: `carte-trajet__etape${arriveeEtape ? " carte-trajet__etape--arrivee" : ""}` }, [
      creerElement("span", { classe: "carte-trajet__heure", texte: h }),
      creerElement("span", { classe: "carte-trajet__ville", texte: ville }),
    ]);

  let placesTexte = `${pluriel(restantes, "place libre", "places libres")} sur ${total}`;
  if (!apercu && restantes <= 0) {
    placesTexte = `Complet · ${pluriel(total, "place")}`;
  }
  if (apercu) {
    placesTexte = pluriel(total, "place proposée", "places proposées");
  }

  // Actions selon le mode et l'état du trajet.
  let actions = [];
  if (mode === "catalogue" || mode === "accueil") {
    let principale;
    if (estMoi) {
      principale = actionCarte({ texte: "Modifier", contexte, classe: "btn--secondaire", href: `proposer.html?edit=${encodeURIComponent(trajet.id)}` });
    } else if (statut === "complet") {
      principale = actionCarte({ texte: "Complet", classe: "btn--primaire", desactive: true });
    } else {
      principale = actionCarte({ texte: "Réserver", contexte, classe: "btn--primaire", href: `reserver.html?id=${encodeURIComponent(trajet.id)}` });
    }
    actions = mode === "catalogue"
      ? [actionCarte({ texte: "Détails", contexte, classe: "btn--secondaire", donnees: { details: trajet.id } }), principale]
      : [principale];
  } else if (mode === "choix") {
    actions = [actionCarte({ texte: "Choisir ce trajet", contexte, classe: "btn--primaire", href: `reserver.html?id=${encodeURIComponent(trajet.id)}` })];
  }

  const classes = ["carte-trajet"];
  if (!apercu && statut !== "publie") {
    classes.push("carte-trajet--inactive");
  }
  if (apercu) {
    classes.push("carte-trajet--statique");
  }

  return creerElement("article", { classe: classes.join(" ") }, [
    creerElement("h3", { classe: "visuellement-masque", texte: `${depart} → ${destination}, ${dateLisible} à ${heure}` }),
    creerElement("div", { classe: "carte-trajet__haut" }, [
      creerElement("span", { classe: "carte-trajet__date" }, [icone("calendrier"), dateLisible]),
      apercu ? creerBadge("Aperçu", "info") : badgeDisponibilite(trajet),
    ]),
    creerElement("div", { classe: "carte-trajet__parcours" }, [
      etape(heure, depart, false),
      creerElement("p", { classe: "carte-trajet__duree", texte: infosDuree }),
      etape(heureArrivee, destination, true),
    ]),
    creerElement("div", { classe: "carte-trajet__bas" }, [
      creerElement("div", { classe: "carte-trajet__conducteur" }, [
        creerAvatar(nom, estMoi || apercu ? lireProfil().photo : null),
        creerElement("span", { classe: "carte-trajet__identite" }, [
          creerElement("span", { classe: "carte-trajet__nom", texte: estMoi && !apercu ? `${nom} (vous)` : nom }),
          creerElement("span", { classe: "carte-trajet__places", texte: placesTexte }),
        ]),
      ]),
      creerElement("p", { classe: "carte-trajet__prix" }, [
        creerElement("span", { classe: "carte-trajet__montant", texte: prix }),
        creerElement("span", { classe: "carte-trajet__unite", texte: "par place" }),
      ]),
    ]),
    actions.length
      ? creerElement("div", { classe: `carte-trajet__actions${actions.length === 1 ? " carte-trajet__actions--simple" : ""}` }, actions)
      : null,
  ]);
}

/**
 * Élément d'information de la fiche détaillée (icône, libellé, valeur).
 * @param {string} nomIcone
 * @param {string} libelle
 * @param {string} valeur
 * @returns {HTMLElement}
 */
function infoTrajet(nomIcone, libelle, valeur) {
  return creerElement("div", { classe: "infos-trajet__element" }, [
    creerElement("span", { classe: "infos-trajet__icone" }, [icone(nomIcone)]),
    creerElement("span", {}, [
      creerElement("span", { classe: "infos-trajet__libelle", texte: libelle }),
      creerElement("span", { classe: "infos-trajet__valeur", texte: valeur }),
    ]),
  ]);
}

/**
 * Fiche détaillée d'un trajet (modale du catalogue et page Réserver) :
 * parcours, horaires, point de rencontre, conducteur, places, prix, conditions.
 * @param {Object} trajet
 * @returns {DocumentFragment}
 */
function creerDetailsTrajet(trajet) {
  const { distance, duree, arrivee } = infosParcours(trajet);
  const meta = [formaterDate(trajet.date, "long")];
  if (distance !== null) {
    meta.push(`${formaterNombre(distance)} km`, `environ ${formaterDuree(duree)}`);
  }
  const statut = statutTrajet(trajet);
  const restantes = statut === "complet" ? "Aucune, le trajet est complet" : `${trajet.placesRestantes} sur ${trajet.placesTotal}`;

  const fragment = document.createDocumentFragment();
  fragment.append(
    creerElement("div", { classe: "fiche-trajet__entete" }, [
      creerElement("div", { classe: "itineraire" }, [
        creerElement("span", { classe: "itineraire__ville", texte: trajet.depart }),
        icone("fleche-droite", "itineraire__fleche"),
        creerElement("span", { classe: "itineraire__ville", texte: trajet.destination }),
        creerElement("p", { classe: "itineraire__meta", texte: meta.join(" · ") }),
      ]),
      statut === "publie" ? badgeDisponibilite(trajet) : badgeStatutTrajet(statut),
    ]),
    creerElement("div", { classe: "infos-trajet" }, [
      infoTrajet("horloge", "Départ", trajet.heure),
      infoTrajet("horloge", "Arrivée estimée", arrivee ? `${arrivee.heure}${arrivee.joursEnPlus ? " (le lendemain)" : ""}` : "—"),
      infoTrajet("epingle", "Point de rencontre", trajet.pointRencontre),
      infoTrajet("utilisateur", "Conducteur", trajet.auteur === "moi" ? `${trajet.conducteur} (vous)` : trajet.conducteur),
      infoTrajet("places", "Places disponibles", restantes),
      infoTrajet("piece", "Prix par place", formaterMontant(trajet.prix)),
    ])
  );
  if (trajet.conditions && trajet.conditions.length) {
    fragment.append(
      creerElement("div", { classe: "bloc-texte" }, [
        creerElement("p", { classe: "bloc-texte__titre", texte: "Conditions du trajet" }),
        creerElement("ul", { classe: "liste-tags" }, trajet.conditions.map((condition) => creerElement("li", { classe: "tag", texte: condition }))),
      ])
    );
  }
  if (trajet.precisions) {
    fragment.append(
      creerElement("div", { classe: "bloc-texte" }, [
        creerElement("p", { classe: "bloc-texte__titre", texte: "Précisions du conducteur" }),
        creerElement("p", { texte: trajet.precisions }),
      ])
    );
  }
  return fragment;
}

/** Action mise en avant pour chaque rôle du profil. */
const ACTIONS_ROLE = Object.freeze({
  rechercher: Object.freeze({ href: "rechercher.html", icone: "loupe", texte: "Rechercher un trajet" }),
  proposer: Object.freeze({ href: "proposer.html", icone: "plus", texte: "Proposer un trajet" }),
});

/**
 * Met en avant l'action du rôle choisi dans le profil (EF-MES-12) : un conducteur
 * voit d'abord « Proposer un trajet », un passager « Rechercher un trajet ».
 * Aucune action n'est retirée : les deux restent dans le menu.
 * @param {string} [role] - Rôle à appliquer ; par défaut celui du profil enregistré.
 */
function appliquerRole(role = lireProfil().role) {
  const conducteur = role === "conducteur";

  // Bouton de l'en-tête (masqué en CSS sur la page vers laquelle il mène).
  const cta = document.querySelector(".entete__cta");
  if (cta) {
    const action = conducteur ? ACTIONS_ROLE.proposer : ACTIONS_ROLE.rechercher;
    cta.setAttribute("href", action.href);
    cta.replaceChildren(icone(action.icone), action.texte);
  }

  // Boutons principaux de l'accueil : l'action du rôle passe en premier et en bleu plein.
  const groupe = document.querySelector("[data-actions-role]");
  if (groupe) {
    const rechercher = groupe.querySelector('[data-action-role="rechercher"]');
    const proposer = groupe.querySelector('[data-action-role="proposer"]');
    const [principal, secondaire] = conducteur ? [proposer, rechercher] : [rechercher, proposer];
    principal.classList.replace("btn--secondaire", "btn--primaire");
    secondaire.classList.replace("btn--primaire", "btn--secondaire");
    if (groupe.firstElementChild !== principal) {
      groupe.prepend(principal);
    }
  }
}

/**
 * Prévient l'utilisateur si les données ont dû être réinitialisées au chargement.
 * @param {{etat: string}} resultat - Valeur renvoyée par initialiserDonnees().
 */
function signalerEtatDonnees(resultat) {
  if (resultat.etat === "restaure") {
    notifier("Les données enregistrées étaient illisibles : le jeu de démonstration a été restauré.", { type: "alerte", titre: "Données restaurées", duree: 8000 });
  } else if (resultat.etat === "memoire") {
    notifier("Le stockage du navigateur est indisponible : vos changements seront perdus en quittant la page.", { type: "alerte", titre: "Mode temporaire", duree: 0 });
  }
}

/* ==========================================================================
   9. Initialisation (le script est chargé avec defer : le DOM est prêt)
   ========================================================================== */

/** Prépare les données puis active les composants communs présents sur la page. */
function initialiserInterface() {
  obtenirZoneToasts();
  obtenirZoneAnnonces();
  signalerEtatDonnees(initialiserDonnees());
  surRestaurationDonnees(() => signalerEtatDonnees({ etat: "restaure" }));
  remplirListesVilles();
  appliquerRole();
  window.addEventListener("storage", (evenement) => {
    if (evenement.key === CLES_STOCKAGE.profil || evenement.key === null) {
      appliquerRole();
    }
  });
  initialiserEntete();
  initialiserAncres();
  document.querySelectorAll("dialog.modale").forEach(preparerModale);
  initialiserSteppers();
  initialiserBasculeurs();
  initialiserCurseurs();
}

initialiserInterface();
