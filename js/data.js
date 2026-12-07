/**
 * GreenMobility — js/data.js
 * Données de référence et jeu de démonstration. Aucun accès au DOM.
 *
 * - VILLES : les 8 villes des formulaires et des filtres.
 * - DISTANCES : distances routières approximatives des 28 paires de villes.
 * - HYPOTHESES : paramètres des calculs d'économies et de CO₂ (§7 du cahier des charges),
 *   modifiables en un seul endroit.
 * - ROLES : rôles proposés dans le profil (passager, conducteur, les deux).
 * - UTILISATEUR : identité de l'utilisateur simulé (auteur « moi »), profil par défaut.
 * - creerJeuDemo() : 19 trajets (16 à venir, 3 passés) et 7 réservations,
 *   dont les dates sont calculées à partir du jour courant.
 */
"use strict";

/** Version du jeu de données : la changer réécrit la démonstration au prochain chargement. */
const VERSION_DONNEES = "1.0";

/** Villes proposées dans les listes, dans l'ordre d'affichage. */
const VILLES = Object.freeze(["Tunis", "Sousse", "Monastir", "Mahdia", "Kairouan", "Sfax", "Nabeul", "Bizerte"]);

/**
 * Distances routières approximatives en km (une entrée par paire, dans un seul sens).
 * @type {ReadonlyArray<[string, string, number]>}
 */
const DISTANCES = Object.freeze([
  ["Tunis", "Sousse", 140],
  ["Tunis", "Monastir", 160],
  ["Tunis", "Mahdia", 205],
  ["Tunis", "Kairouan", 155],
  ["Tunis", "Sfax", 270],
  ["Tunis", "Nabeul", 65],
  ["Tunis", "Bizerte", 65],
  ["Sousse", "Monastir", 22],
  ["Sousse", "Mahdia", 60],
  ["Sousse", "Kairouan", 57],
  ["Sousse", "Sfax", 130],
  ["Sousse", "Nabeul", 100],
  ["Sousse", "Bizerte", 205],
  ["Monastir", "Mahdia", 45],
  ["Monastir", "Kairouan", 75],
  ["Monastir", "Sfax", 145],
  ["Monastir", "Nabeul", 120],
  ["Monastir", "Bizerte", 225],
  ["Mahdia", "Kairouan", 100],
  ["Mahdia", "Sfax", 105],
  ["Mahdia", "Nabeul", 165],
  ["Mahdia", "Bizerte", 270],
  ["Kairouan", "Sfax", 135],
  ["Kairouan", "Nabeul", 130],
  ["Kairouan", "Bizerte", 220],
  ["Sfax", "Nabeul", 230],
  ["Sfax", "Bizerte", 335],
  ["Nabeul", "Bizerte", 125],
]);

/** Hypothèses de calcul (§7.1) : indicatives, affichées sur la page Mes trajets. */
const HYPOTHESES = Object.freeze({
  /** Émissions d'une voiture thermique moyenne, en kg de CO₂ par km. */
  facteurEmission: 0.19,
  /** Consommation moyenne, en litres pour 100 km. */
  consommation: 6.5,
  /** Prix indicatif du litre de sans-plomb, en TND. */
  prixCarburant: 2.525,
  /** Coût kilométrique d'une voiture seule (carburant), en TND par km : 6,5 / 100 × 2,525. */
  coutKm: (6.5 / 100) * 2.525,
  /** Vitesse moyenne utilisée pour estimer la durée d'un trajet, en km/h. */
  vitesseMoyenneKmH: 75,
  /** Limites de l'estimation, affichées à l'utilisateur. */
  limites: Object.freeze([
    "Le calcul suppose que chaque place réservée remplace un trajet seul en voiture ; c'est une hypothèse haute.",
    "Le détour éventuel du conducteur pour prendre ses passagers n'est pas compté.",
    "Le mode de transport que le passager aurait réellement utilisé (louage, bus, train) n'est pas pris en compte.",
    "Seul le carburant entre dans le coût d'une voiture seule : ni l'usure, ni l'assurance, ni le péage.",
    "Les distances sont des distances routières approximatives entre centres-villes.",
  ]),
});

/**
 * Rôles du profil (EF-MES-12) : le rôle met en avant une action, il n'en interdit aucune.
 * @type {Readonly<Record<"passager"|"conducteur"|"les-deux", {libelle: string, detail: string}>>}
 */
const ROLES = Object.freeze({
  passager: Object.freeze({ libelle: "Passager", detail: "Je cherche des places" }),
  conducteur: Object.freeze({ libelle: "Conducteur", detail: "Je propose mes places" }),
  "les-deux": Object.freeze({ libelle: "Passager et conducteur", detail: "Je fais les deux" }),
});

/** Rôle du profil par défaut. */
const ROLE_PAR_DEFAUT = "les-deux";

/** Utilisateur simulé : les trajets dont l'auteur vaut « moi » lui appartiennent. Sert aussi de profil par défaut. */
const UTILISATEUR = Object.freeze({
  nom: "Sami Ben Amor",
  prenom: "Sami",
  nomFamille: "Ben Amor",
  email: "sami.benamor@example.com",
  telephone: "22123456",
});

/**
 * Date locale « AAAA-MM-JJ » dans n jours (n négatif = passé).
 * La date locale est utilisée, et non toISOString() qui donne la date UTC.
 * @param {number} n
 * @returns {string}
 */
function dansNJours(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const jj = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${jj}`;
}

/**
 * Référence de démonstration au format GM-XXX-AAAAMMJJ-XXXX, datée du jour de création.
 * @param {string} prefixe - "OFF" ou "RES".
 * @param {string} dateISO - Date de création AAAA-MM-JJ.
 * @param {string} code - 4 caractères.
 * @returns {string}
 */
function referenceDemo(prefixe, dateISO, code) {
  return `GM-${prefixe}-${dateISO.replace(/-/g, "")}-${code}`;
}

/**
 * Construit un trajet de démonstration.
 * @param {Object} t - Valeurs propres au trajet ; jour et creeIlYa sont des décalages en jours.
 * @returns {Object} Trajet au format enregistré dans gm_trajets.
 */
function trajetDemo(t) {
  const creeLe = dansNJours(-t.creeIlYa);
  const estMoi = t.auteur === "moi";
  return {
    id: t.id,
    ref: referenceDemo("OFF", creeLe, t.code),
    depart: t.depart,
    destination: t.destination,
    date: dansNJours(t.jour),
    heure: t.heure,
    prix: t.prix,
    conducteur: estMoi ? UTILISATEUR.nom : t.conducteur,
    email: estMoi ? UTILISATEUR.email : t.email,
    placesTotal: t.placesTotal,
    placesRestantes: t.placesRestantes,
    pointRencontre: t.pointRencontre,
    conditions: t.conditions || [],
    precisions: t.precisions || "",
    auteur: estMoi ? "moi" : "demo",
    statut: "publie",
    creeLe: `${creeLe}T${t.creeA || "10:00"}`,
  };
}

/**
 * Construit une réservation de démonstration.
 * @param {Object} r - Valeurs propres à la réservation ; creeIlYa est un décalage en jours.
 * @param {Object} trajet - Trajet réservé (pour le prix unitaire).
 * @returns {Object} Réservation au format enregistré dans gm_reservations.
 */
function reservationDemo(r, trajet) {
  const creeLe = dansNJours(-r.creeIlYa);
  const reservation = {
    ref: referenceDemo("RES", creeLe, r.code),
    trajetId: trajet.id,
    nom: r.nom,
    prenom: r.prenom,
    email: r.email,
    telephone: r.telephone,
    places: r.places,
    prixUnitaire: trajet.prix,
    total: trajet.prix * r.places,
    statut: r.statut || "confirmee",
    parMoi: r.parMoi,
    creeLe: `${creeLe}T${r.creeA || "18:30"}`,
  };
  if (reservation.statut === "annulee") {
    reservation.annuleeLe = `${dansNJours(-r.annuleeIlYa)}T09:10`;
  }
  return reservation;
}

/**
 * Crée un jeu de démonstration neuf (nouveaux objets à chaque appel) :
 * - 16 trajets à venir de J+1 à J+21 : 2 complets, 3 avec une dernière place,
 *   2 proposés par l'utilisateur simulé ;
 * - 3 trajets passés (J−10, J−20, J−40), absents du catalogue, dont 1 proposé
 *   par l'utilisateur pour l'historique de ses statistiques ;
 * - 4 réservations de l'utilisateur (2 à venir, 1 effectuée, 1 annulée) et
 *   3 réservations reçues de passagers fictifs sur ses offres.
 * @returns {{trajets: Object[], reservations: Object[]}}
 */
function creerJeuDemo() {
  const trajets = [
    { id: "TRJ-001", code: "K7Q2", depart: "Sousse", destination: "Tunis", jour: 1, heure: "07:30", prix: 12, conducteur: "Amine Ben Ali", email: "amine.benali@example.com", placesTotal: 4, placesRestantes: 2, pointRencontre: "Gare de Sousse (Bab Jedid)", conditions: ["Non-fumeur", "1 bagage cabine"], precisions: "Départ à l'heure, courte pause café à Enfidha.", creeIlYa: 6 },
    { id: "TRJ-002", code: "M3TA", depart: "Tunis", destination: "Sousse", jour: 2, heure: "17:45", prix: 12, conducteur: "Sarra Trabelsi", email: "sarra.trabelsi@example.com", placesTotal: 3, placesRestantes: 1, pointRencontre: "Station de métro Bab Saadoun", conditions: ["Non-fumeur", "Musique douce"], creeIlYa: 5 },
    { id: "TRJ-003", code: "P8LE", depart: "Sousse", destination: "Kairouan", jour: 3, heure: "16:00", prix: 5, conducteur: "Mehdi Gharbi", email: "mehdi.gharbi@example.com", placesTotal: 4, placesRestantes: 3, pointRencontre: "Faculté de médecine de Sousse, entrée principale", conditions: ["Non-fumeur", "Bagages acceptés"], creeIlYa: 9 },
    { id: "TRJ-004", code: "C4WN", depart: "Monastir", destination: "Sousse", jour: 1, heure: "08:00", prix: 2.5, conducteur: "Ines Jaziri", email: "ines.jaziri@example.com", placesTotal: 3, placesRestantes: 0, pointRencontre: "Gare de Monastir (métro du Sahel)", conditions: ["Non-fumeur"], creeIlYa: 8 },
    { id: "TRJ-005", code: "R2HB", depart: "Sousse", destination: "Sfax", jour: 4, heure: "09:15", prix: 11, conducteur: "Youssef Hammami", email: "youssef.hammami@example.com", placesTotal: 4, placesRestantes: 2, pointRencontre: "Station-service de Sousse Sud, sortie d'autoroute", conditions: ["1 bagage cabine", "Animaux acceptés"], creeIlYa: 7 },
    { id: "TRJ-006", code: "F6JD", depart: "Tunis", destination: "Bizerte", jour: 5, heure: "18:30", prix: 6, conducteur: "Nour Mansouri", email: "nour.mansouri@example.com", placesTotal: 3, placesRestantes: 1, pointRencontre: "Station de métro République", conditions: ["Non-fumeur"], creeIlYa: 4 },
    { id: "TRJ-007", code: "S5VK", depart: "Sousse", destination: "Mahdia", jour: 6, heure: "14:00", prix: 5, auteur: "moi", placesTotal: 4, placesRestantes: 2, pointRencontre: "Polytechnique Sousse, entrée principale", precisions: "Un bagage cabine par personne. Dépôt possible à la gare de Mahdia.", creeIlYa: 3 },
    { id: "TRJ-008", code: "B9XG", depart: "Kairouan", destination: "Sousse", jour: 7, heure: "07:00", prix: 5, conducteur: "Mehdi Gharbi", email: "mehdi.gharbi@example.com", placesTotal: 4, placesRestantes: 4, pointRencontre: "Place des Martyrs, Kairouan", conditions: ["Non-fumeur", "Bagages acceptés"], creeIlYa: 2, creeA: "08:40" },
    { id: "TRJ-009", code: "H2MZ", depart: "Tunis", destination: "Nabeul", jour: 8, heure: "10:00", prix: 6, conducteur: "Rania Chebbi", email: "rania.chebbi@example.com", placesTotal: 3, placesRestantes: 2, pointRencontre: "Gare routière Bab Alioua", conditions: ["Animaux acceptés", "Musique douce"], creeIlYa: 2, creeA: "17:15" },
    { id: "TRJ-010", code: "T7RC", depart: "Sfax", destination: "Sousse", jour: 9, heure: "15:30", prix: 11, conducteur: "Youssef Hammami", email: "youssef.hammami@example.com", placesTotal: 4, placesRestantes: 1, pointRencontre: "Faculté des sciences de Sfax", conditions: ["1 bagage cabine"], creeIlYa: 10 },
    { id: "TRJ-011", code: "D4PU", depart: "Tunis", destination: "Kairouan", jour: 10, heure: "08:30", prix: 13, conducteur: "Walid Ferchichi", email: "walid.ferchichi@example.com", placesTotal: 4, placesRestantes: 0, pointRencontre: "Place Pasteur, Tunis", conditions: ["Non-fumeur", "Bagages acceptés"], creeIlYa: 11 },
    { id: "TRJ-012", code: "N6YE", depart: "Sousse", destination: "Monastir", jour: 11, heure: "12:00", prix: 2.5, conducteur: "Ines Jaziri", email: "ines.jaziri@example.com", placesTotal: 3, placesRestantes: 2, pointRencontre: "Gare de Sousse (Bab Jedid)", conditions: ["Non-fumeur"], creeIlYa: 1, creeA: "09:30" },
    { id: "TRJ-013", code: "W3KS", depart: "Tunis", destination: "Sfax", jour: 12, heure: "06:45", prix: 22, conducteur: "Olfa Ayari", email: "olfa.ayari@example.com", placesTotal: 4, placesRestantes: 3, pointRencontre: "Gare de Tunis, place Barcelone", conditions: ["Non-fumeur", "2 pauses prévues"], precisions: "Trajet par l'autoroute A1, arrivée au centre-ville de Sfax.", creeIlYa: 1, creeA: "14:05" },
    { id: "TRJ-014", code: "G8FA", depart: "Sousse", destination: "Tunis", jour: 14, heure: "18:00", prix: 12, auteur: "moi", placesTotal: 3, placesRestantes: 2, pointRencontre: "Polytechnique Sousse, entrée principale", precisions: "Retour du week-end, arrêt possible à Enfidha.", creeIlYa: 1, creeA: "20:20" },
    { id: "TRJ-015", code: "L5QT", depart: "Mahdia", destination: "Monastir", jour: 16, heure: "09:00", prix: 4, conducteur: "Aziz Khelifi", email: "aziz.khelifi@example.com", placesTotal: 4, placesRestantes: 3, pointRencontre: "Corniche de Mahdia, près du port", conditions: ["Bagages acceptés"], creeIlYa: 12 },
    { id: "TRJ-016", code: "V9BH", depart: "Bizerte", destination: "Tunis", jour: 21, heure: "07:15", prix: 6, conducteur: "Nour Mansouri", email: "nour.mansouri@example.com", placesTotal: 3, placesRestantes: 2, pointRencontre: "Gare de Bizerte", conditions: ["Non-fumeur"], creeIlYa: 0, creeA: "07:05" },
    // Trajets passés : absents du catalogue, utilisés par l'historique et les statistiques.
    { id: "TRJ-017", code: "E2NM", depart: "Tunis", destination: "Sousse", jour: -10, heure: "17:00", prix: 12, conducteur: "Sarra Trabelsi", email: "sarra.trabelsi@example.com", placesTotal: 3, placesRestantes: 1, pointRencontre: "Station de métro Bab Saadoun", conditions: ["Non-fumeur"], creeIlYa: 18 },
    { id: "TRJ-018", code: "A6RP", depart: "Sousse", destination: "Monastir", jour: -20, heure: "08:15", prix: 2.5, conducteur: "Ines Jaziri", email: "ines.jaziri@example.com", placesTotal: 3, placesRestantes: 0, pointRencontre: "Gare de Sousse (Bab Jedid)", conditions: ["Non-fumeur"], creeIlYa: 25 },
    { id: "TRJ-019", code: "Y4CW", depart: "Sousse", destination: "Tunis", jour: -40, heure: "18:00", prix: 12, auteur: "moi", placesTotal: 3, placesRestantes: 2, pointRencontre: "Polytechnique Sousse, entrée principale", precisions: "Départ après les cours.", creeIlYa: 47 },
  ].map(trajetDemo);

  const parId = (id) => trajets.find((t) => t.id === id);
  const moi = { nom: UTILISATEUR.nomFamille, prenom: UTILISATEUR.prenom, email: UTILISATEUR.email, telephone: UTILISATEUR.telephone, parMoi: true };

  const reservations = [
    // Réservations de l'utilisateur simulé : 2 à venir, 1 effectuée, 1 annulée.
    reservationDemo({ ...moi, code: "J4TX", places: 1, creeIlYa: 2 }, parId("TRJ-001")),
    reservationDemo({ ...moi, code: "U7KB", places: 1, creeIlYa: 1 }, parId("TRJ-003")),
    reservationDemo({ ...moi, code: "Q3ZD", places: 1, creeIlYa: 15 }, parId("TRJ-017")),
    reservationDemo({ ...moi, code: "X8HM", places: 2, creeIlYa: 5, statut: "annulee", annuleeIlYa: 3 }, parId("TRJ-005")),
    // Réservations reçues sur les offres de l'utilisateur (exclues de ses dépenses).
    reservationDemo({ code: "Z5LN", nom: "Mejri", prenom: "Lina", email: "lina.mejri@example.com", telephone: "98456123", places: 2, creeIlYa: 2, parMoi: false }, parId("TRJ-007")),
    reservationDemo({ code: "C2RW", nom: "Dridi", prenom: "Omar", email: "omar.dridi@example.com", telephone: "55789012", places: 1, creeIlYa: 0, creeA: "08:10", parMoi: false }, parId("TRJ-014")),
    reservationDemo({ code: "K9EF", nom: "Sassi", prenom: "Hiba", email: "hiba.sassi@example.com", telephone: "29345678", places: 1, creeIlYa: 44, parMoi: false }, parId("TRJ-019")),
  ];

  return { trajets, reservations };
}
