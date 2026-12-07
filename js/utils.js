/**
 * GreenMobility — js/utils.js
 * Fonctions utilitaires pures, sans accès au DOM.
 *
 *  1. Dates et heures (dates locales AAAA-MM-JJ, formats français)
 *  2. Nombres et montants (Intl.NumberFormat fr-TN, devise TND)
 *  3. Texte (normalisation pour la recherche, pluriels, initiales)
 *  4. Calculs (§7 : distance, durée, CO₂ évité, économie, prix conseillé)
 *  5. Statuts calculés et règles de réservation (§5.3, RG-01, RG-11)
 *  6. Références uniques (RG-09)
 *  7. Validation des champs (§6.2 à §6.4)
 *  8. Export CSV (tableur en français : séparateur « ; », virgule décimale)
 */
"use strict";

const LOCALE = "fr-TN";

/* ==========================================================================
   1. Dates et heures
   ========================================================================== */

const FORMATS_DATE = {
  court: new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short" }),
  moyen: new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
  long: new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  moisCourt: new Intl.DateTimeFormat(LOCALE, { month: "short" }),
  moisLong: new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" }),
};

/**
 * Date locale au format AAAA-MM-JJ (toISOString donnerait la date UTC).
 * @param {Date} date
 * @returns {string}
 */
function dateVersISO(date) {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const jj = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${jj}`;
}

/** @returns {string} Date du jour AAAA-MM-JJ. */
function aujourdhuiISO() {
  return dateVersISO(new Date());
}

/**
 * Ajoute n jours à une date AAAA-MM-JJ.
 * @param {string} iso
 * @param {number} n
 * @returns {string}
 */
function ajouterJoursISO(iso, n) {
  const date = isoVersDate(iso);
  date.setDate(date.getDate() + n);
  return dateVersISO(date);
}

/**
 * Convertit une date AAAA-MM-JJ et une heure HH:MM en Date locale.
 * @param {string} iso
 * @param {string} [heure]
 * @returns {Date|null} null si la date ou l'heure est invalide.
 */
function isoVersDate(iso, heure = "00:00") {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  const h = /^(\d{2}):(\d{2})$/.exec(heure || "");
  if (!d || !h) {
    return null;
  }
  const date = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(h[1]), Number(h[2]));
  // Rejette les dates impossibles (31 février…) que Date corrige silencieusement.
  return date.getDate() === Number(d[3]) && date.getMonth() === Number(d[2]) - 1 ? date : null;
}

/**
 * Horodatage local AAAA-MM-JJTHH:MM (champ creeLe).
 * @param {Date} [date]
 * @returns {string}
 */
function horodatage(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${dateVersISO(date)}T${hh}:${mi}`;
}

/**
 * @param {{date: string, heure: string}} trajet
 * @returns {Date|null} Date et heure de départ.
 */
function dateHeureTrajet(trajet) {
  return isoVersDate(trajet.date, trajet.heure);
}

/**
 * Un trajet est passé dès que son heure de départ est atteinte.
 * @param {{date: string, heure: string}} trajet
 * @param {Date} [maintenant]
 * @returns {boolean}
 */
function estTrajetPasse(trajet, maintenant = new Date()) {
  const depart = dateHeureTrajet(trajet);
  return !depart || depart <= maintenant;
}

/**
 * Formate une date AAAA-MM-JJ en français.
 * @param {string} iso
 * @param {"court"|"moyen"|"long"} [style] - « lun. 7 déc. », « lun. 7 déc. 2026 » ou « lundi 7 décembre 2026 ».
 * @returns {string}
 */
function formaterDate(iso, style = "court") {
  const date = isoVersDate(iso);
  return date ? FORMATS_DATE[style].format(date) : "";
}

/**
 * « Aujourd'hui » ou « Demain » si la date est proche, sinon chaîne vide.
 * @param {string} iso
 * @returns {string}
 */
function jourRelatif(iso) {
  const aujourdhui = aujourdhuiISO();
  if (iso === aujourdhui) {
    return "Aujourd'hui";
  }
  if (iso === ajouterJoursISO(aujourdhui, 1)) {
    return "Demain";
  }
  return "";
}

/**
 * Heure d'arrivée estimée.
 * @param {string} heure - HH:MM
 * @param {number} minutes - Durée à ajouter.
 * @returns {{heure: string, joursEnPlus: number}}
 */
function ajouterMinutes(heure, minutes) {
  const [h, m] = heure.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const minutesDuJour = ((total % 1440) + 1440) % 1440;
  return {
    heure: `${String(Math.floor(minutesDuJour / 60)).padStart(2, "0")}:${String(minutesDuJour % 60).padStart(2, "0")}`,
    joursEnPlus: Math.floor(total / 1440),
  };
}

/**
 * Durée lisible : « 45 min », « 2 h », « 1 h 50 ».
 * @param {number} minutes
 * @returns {string}
 */
function formaterDuree(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) {
    return `${m} min`;
  }
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/**
 * @param {string} iso - Date AAAA-MM-JJ.
 * @returns {string} Clé de mois AAAA-MM.
 */
function cleMois(iso) {
  return iso.slice(0, 7);
}

/**
 * @param {string} cle - Mois AAAA-MM.
 * @param {"court"|"long"} [style] - « déc. » ou « décembre 2026 ».
 * @returns {string}
 */
function formaterMois(cle, style = "court") {
  const date = isoVersDate(`${cle}-01`);
  return date ? FORMATS_DATE[style === "long" ? "moisLong" : "moisCourt"].format(date) : cle;
}

/**
 * Mois suivant.
 * @param {string} cle - AAAA-MM
 * @returns {string}
 */
function moisSuivant(cle) {
  const [a, m] = cle.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/* ==========================================================================
   2. Nombres et montants
   ========================================================================== */

const FORMAT_MONTANT = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "TND" });
const FORMATS_NOMBRE = new Map();

/**
 * Montant en dinars : 12 → « 12,000 DT » (3 décimales, norme du dinar tunisien).
 * @param {number} montant
 * @returns {string}
 */
function formaterMontant(montant) {
  return FORMAT_MONTANT.format(montant);
}

/**
 * Nombre au format français avec un nombre fixe de décimales.
 * @param {number} valeur
 * @param {number} [decimales]
 * @returns {string}
 */
function formaterNombre(valeur, decimales = 0) {
  if (!FORMATS_NOMBRE.has(decimales)) {
    FORMATS_NOMBRE.set(decimales, new Intl.NumberFormat(LOCALE, { minimumFractionDigits: decimales, maximumFractionDigits: decimales }));
  }
  return FORMATS_NOMBRE.get(decimales).format(valeur);
}

/**
 * Masse de CO₂ arrondie à 0,1 kg : « 26,6 kg ».
 * @param {number} kg
 * @param {number} [decimales]
 * @returns {string}
 */
function formaterCO2(kg, decimales = 1) {
  return `${formaterNombre(kg, decimales)} kg`;
}

/**
 * Arrondi au demi-dinar le plus proche.
 * @param {number} valeur
 * @returns {number}
 */
function arrondirDemi(valeur) {
  return Math.round(valeur * 2) / 2;
}

/**
 * Arrondi à un nombre de décimales, pour les fichiers exportés : 2.5249 → 2.525 (3 décimales).
 * @param {number} valeur
 * @param {number} decimales
 * @returns {number}
 */
function arrondir(valeur, decimales) {
  const facteur = 10 ** decimales;
  return Math.round(valeur * facteur) / facteur;
}

/**
 * Borne une valeur entre un minimum et un maximum.
 * @param {number} valeur
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function borner(valeur, min, max) {
  return Math.min(max, Math.max(min, valeur));
}

/* ==========================================================================
   3. Texte
   ========================================================================== */

/**
 * Texte comparable pour la recherche : minuscules, sans accents ni espaces en trop.
 * « Kairouan » et « KAIROUAN » donnent « kairouan » ; « Bab Saâdoun » donne « bab saadoun ».
 * @param {string} texte
 * @returns {string}
 */
function normaliserTexte(texte) {
  return String(texte ?? "")
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Accord simple : 0 ou 1 au singulier, sinon au pluriel.
 * @param {number} n
 * @param {string} singulier
 * @param {string} [pluriel]
 * @returns {string} « 1 place », « 3 places ».
 */
function pluriel(n, singulier, pluriel = `${singulier}s`) {
  return `${formaterNombre(n)} ${Math.abs(n) > 1 ? pluriel : singulier}`;
}

/**
 * Initiales d'un nom pour l'avatar : « Amine Ben Ali » → « AB ».
 * @param {string} nom
 * @returns {string}
 */
function initiales(nom) {
  const mots = String(nom || "").trim().split(/[\s-]+/).filter(Boolean);
  if (mots.length === 0) {
    return "?";
  }
  const premiere = mots[0][0];
  const seconde = mots.length > 1 ? mots[1][0] : "";
  return (premiere + seconde).toLocaleUpperCase("fr");
}

/**
 * @param {{depart: string, destination: string}} trajet
 * @returns {string} « Sousse → Tunis »
 */
function libelleTrajet(trajet) {
  return `${trajet.depart} → ${trajet.destination}`;
}

/**
 * @param {{prenom: string, nom: string}} personne
 * @returns {string} « Sami Ben Amor »
 */
function nomComplet(personne) {
  return `${personne.prenom} ${personne.nom}`.trim();
}

/* ==========================================================================
   4. Calculs (§7)
   ========================================================================== */

let tableDistances = null;

/**
 * Distance routière entre deux villes, dans un sens ou dans l'autre.
 * @param {string} villeA
 * @param {string} villeB
 * @returns {number|null} Distance en km, null si la paire est inconnue.
 */
function distanceEntre(villeA, villeB) {
  if (!tableDistances) {
    tableDistances = new Map();
    for (const [a, b, km] of DISTANCES) {
      tableDistances.set(`${a}|${b}`, km);
      tableDistances.set(`${b}|${a}`, km);
    }
  }
  return tableDistances.get(`${villeA}|${villeB}`) ?? null;
}

/**
 * Durée estimée à vitesse moyenne constante, arrondie à 5 minutes.
 * @param {number} distanceKm
 * @returns {number} Minutes.
 */
function dureeEstimee(distanceKm) {
  return Math.max(5, Math.round(((distanceKm / HYPOTHESES.vitesseMoyenneKmH) * 60) / 5) * 5);
}

/**
 * Coût en carburant du trajet fait seul en voiture : d × c.
 * @param {number} distanceKm
 * @returns {number} TND
 */
function coutVoitureSeule(distanceKm) {
  return distanceKm * HYPOTHESES.coutKm;
}

/**
 * CO₂ évité par une réservation : d × F × p.
 * @param {number} distanceKm
 * @param {number} places
 * @returns {number} kg
 */
function calculerCO2(distanceKm, places) {
  return distanceKm * HYPOTHESES.facteurEmission * places;
}

/**
 * Économie d'un passager par rapport au trajet seul : max(0 ; d × c − prix) × p.
 * @param {number} distanceKm
 * @param {number} prixUnitaire
 * @param {number} places
 * @returns {number} TND
 */
function calculerEconomie(distanceKm, prixUnitaire, places) {
  return Math.max(0, coutVoitureSeule(distanceKm) - prixUnitaire) * places;
}

/**
 * Prix conseillé : moitié du coût seul en voiture, arrondie à 0,5 DT, entre 1 et 60 DT.
 * @param {number} distanceKm
 * @returns {number} TND
 */
function prixConseille(distanceKm) {
  return borner(arrondirDemi(coutVoitureSeule(distanceKm) / 2), 1, 60);
}

/**
 * Indicateurs d'un trajet calculés à partir de ses villes.
 * @param {{depart: string, destination: string, heure?: string}} trajet
 * @returns {{distance: number|null, duree: number|null, arrivee: {heure: string, joursEnPlus: number}|null}}
 */
function infosParcours(trajet) {
  const distance = distanceEntre(trajet.depart, trajet.destination);
  const duree = distance === null ? null : dureeEstimee(distance);
  const arrivee = duree !== null && /^\d{2}:\d{2}$/.test(trajet.heure || "") ? ajouterMinutes(trajet.heure, duree) : null;
  return { distance, duree, arrivee };
}

/* ==========================================================================
   5. Statuts calculés et règles de réservation
   ========================================================================== */

/**
 * Statut affiché d'un trajet (§5.3) : seuls « publie » et « retire » sont enregistrés.
 * @param {Object} trajet
 * @param {Date} [maintenant]
 * @returns {"retire"|"termine"|"complet"|"publie"}
 */
function statutTrajet(trajet, maintenant = new Date()) {
  if (trajet.statut === "retire") {
    return "retire";
  }
  if (estTrajetPasse(trajet, maintenant)) {
    return "termine";
  }
  return trajet.placesRestantes <= 0 ? "complet" : "publie";
}

/**
 * Statut affiché d'une réservation (§5.3) : « confirmee » devient « à venir » ou « effectuée ».
 * @param {Object} reservation
 * @param {Object|undefined} trajet
 * @param {Date} [maintenant]
 * @returns {"annulee"|"effectuee"|"a-venir"}
 */
function statutReservation(reservation, trajet, maintenant = new Date()) {
  if (reservation.statut === "annulee") {
    return "annulee";
  }
  return !trajet || estTrajetPasse(trajet, maintenant) ? "effectuee" : "a-venir";
}

/**
 * Un trajet est visible dans le catalogue s'il est publié et à venir (EF-REC-10).
 * @param {Object} trajet
 * @param {Date} [maintenant]
 * @returns {boolean}
 */
function estDansCatalogue(trajet, maintenant = new Date()) {
  return trajet.statut === "publie" && !estTrajetPasse(trajet, maintenant);
}

/**
 * Raison pour laquelle un trajet ne peut pas être réservé (RG-01, RG-11).
 * @param {Object|undefined} trajet
 * @param {Date} [maintenant]
 * @returns {null|"introuvable"|"retire"|"termine"|"complet"|"auteur"} null si la réservation est possible.
 */
function blocageReservation(trajet, maintenant = new Date()) {
  if (!trajet) {
    return "introuvable";
  }
  const statut = statutTrajet(trajet, maintenant);
  if (statut !== "publie") {
    return statut;
  }
  return trajet.auteur === "moi" ? "auteur" : null;
}

/** Messages des règles de gestion, communs aux pages et à storage.js. */
const MESSAGES_REGLES = Object.freeze({
  introuvable: "Ce trajet est introuvable : il a peut-être été supprimé de ce navigateur.",
  retire: "Ce trajet a été retiré par son conducteur : il n'est plus réservable.",
  termine: "Ce trajet a déjà eu lieu : il n'est plus réservable.",
  complet: "Ce trajet est complet : toutes les places ont été réservées.",
  auteur: "Vous êtes le conducteur de ce trajet : vous ne pouvez pas y réserver de place.",
  doublon: "Vous avez déjà réservé ce trajet avec cette adresse.",
  "non-modifiable": "Seuls les trajets que vous avez proposés peuvent être modifiés ou retirés.",
  "deja-retire": "Ce trajet est déjà retiré.",
  "non-annulable": "Seule une réservation à venir peut être annulée.",
  stockage: "L'enregistrement a échoué : le stockage du navigateur est plein ou bloqué. Réessayez après avoir libéré de l'espace.",
});

/**
 * Message correspondant à un code de règle.
 * @param {string} code
 * @returns {string}
 */
function messageRegle(code) {
  return MESSAGES_REGLES[code] || "Cette action n'est pas possible.";
}

/* ==========================================================================
   6. Références uniques
   ========================================================================== */

/** Caractères des références, sans 0/O ni 1/I pour éviter les confusions à la lecture. */
const CARACTERES_REFERENCE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Tire n caractères aléatoires (crypto.getRandomValues si disponible).
 * @param {number} n
 * @returns {string}
 */
function caracteresAleatoires(n) {
  const valeurs = new Uint32Array(n);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(valeurs);
  } else {
    for (let i = 0; i < n; i += 1) {
      valeurs[i] = Math.floor(Math.random() * 2 ** 32);
    }
  }
  return Array.from(valeurs, (v) => CARACTERES_REFERENCE[v % CARACTERES_REFERENCE.length]).join("");
}

/**
 * Référence unique GM-OFF-AAAAMMJJ-XXXX ou GM-RES-AAAAMMJJ-XXXX (RG-09) :
 * une nouvelle référence est tirée tant qu'elle existe déjà.
 * @param {"OFF"|"RES"} prefixe
 * @param {Set<string>} existantes - Références déjà enregistrées.
 * @returns {string}
 */
function genererReference(prefixe, existantes) {
  const jour = aujourdhuiISO().replace(/-/g, "");
  let reference;
  do {
    reference = `GM-${prefixe}-${jour}-${caracteresAleatoires(4)}`;
  } while (existantes.has(reference));
  return reference;
}

/* ==========================================================================
   7. Validation des champs (§6.4)
   ========================================================================== */

const REGEX = Object.freeze({
  nom: /^[A-Za-zÀ-ÖØ-öø-ÿ' -]{2,50}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  telephone: /^(\+216)?[2-9]\d{7}$/, // appliquée après suppression des espaces
});

/**
 * Nom ou prénom : 2 à 50 caractères (lettres, espaces, tirets, apostrophes), dont au moins 2 lettres.
 * @param {string} valeur
 * @returns {boolean}
 */
function estNomValide(valeur) {
  const texte = String(valeur || "").trim();
  return REGEX.nom.test(texte) && (texte.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length >= 2;
}

/**
 * @param {string} valeur
 * @returns {boolean}
 */
function estEmailValide(valeur) {
  return REGEX.email.test(String(valeur || "").trim());
}

/**
 * Retire les espaces d'un numéro de téléphone.
 * @param {string} valeur
 * @returns {string}
 */
function normaliserTelephone(valeur) {
  return String(valeur || "").replace(/\s+/g, "");
}

/**
 * Numéro tunisien : 8 chiffres, indicatif +216 facultatif, espaces ignorés.
 * @param {string} valeur
 * @returns {boolean}
 */
function estTelephoneValide(valeur) {
  return REGEX.telephone.test(normaliserTelephone(valeur));
}

/**
 * Numéro enregistré : les 8 chiffres sans indicatif.
 * @param {string} valeur
 * @returns {string}
 */
function telephoneCourt(valeur) {
  return normaliserTelephone(valeur).replace(/^\+216/, "");
}

/**
 * Affichage « 22 123 456 ».
 * @param {string} valeur
 * @returns {string}
 */
function formaterTelephone(valeur) {
  const chiffres = telephoneCourt(valeur);
  return chiffres.length === 8 ? `${chiffres.slice(0, 2)} ${chiffres.slice(2, 5)} ${chiffres.slice(5)}` : chiffres;
}

/**
 * Lit un nombre saisi ; la virgule décimale est acceptée.
 * @param {string} valeur
 * @returns {number} NaN si la saisie n'est pas un nombre.
 */
function lireNombre(valeur) {
  const texte = String(valeur ?? "").trim().replace(",", ".");
  return texte === "" ? Number.NaN : Number(texte);
}

/* ==========================================================================
   8. Export CSV (EF-MES-11)
   ========================================================================== */

/** Séparateur attendu par Excel et LibreOffice Calc configurés en français. */
const SEPARATEUR_CSV = ";";

/**
 * Valeur d'une cellule CSV.
 * - Un nombre prend la virgule décimale : 2.5 → « 2,5 ».
 * - Un texte commençant par = + - @ est précédé d'une apostrophe, pour que le
 *   tableur ne l'exécute pas comme une formule (injection CSV).
 * - Un texte contenant « ; », un guillemet ou un retour à la ligne est entouré
 *   de guillemets, et ses guillemets sont doublés (RFC 4180).
 * @param {string|number|null|undefined} valeur
 * @returns {string}
 */
function celluleCSV(valeur) {
  if (valeur === null || valeur === undefined) {
    return "";
  }
  if (typeof valeur === "number") {
    return Number.isFinite(valeur) ? String(valeur).replace(".", ",") : "";
  }
  let texte = String(valeur);
  if (/^[=+\-@\t\r]/.test(texte)) {
    texte = `'${texte}`;
  }
  return /[";\r\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

/**
 * Construit un fichier CSV : BOM UTF-8 (accents lus correctement par Excel),
 * séparateur « ; » et fins de ligne CRLF.
 * @param {string[]} entetes - Titres des colonnes.
 * @param {Array<Array<string|number|null>>} lignes - Une entrée par ligne, dans l'ordre des colonnes.
 * @returns {string}
 */
function versCSV(entetes, lignes) {
  const texte = [entetes, ...lignes].map((ligne) => ligne.map(celluleCSV).join(SEPARATEUR_CSV)).join("\r\n");
  return `﻿${texte}\r\n`;
}
