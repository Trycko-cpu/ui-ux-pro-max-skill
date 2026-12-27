# MyLizaSwim : le bassin

Site vitrine immersif pour MyLizaSwim : Maliza Grace-Emmy (« Emmy »), maître-nageuse à Bruxelles. Cours particuliers pour bébés nageurs, enfants, ados et adultes, seul, à deux ou à trois, à la piscine ou chez vous.

## Le concept

Le nom fait partie du lieu. À l'accueil, il n'y a pas de bandeau de titre posé sur une image : « Bienvenue chez MYLIZA SWIM » est une enseigne lumineuse accrochée dans l'arche, avec la promesse « Se sentir libre dans l'eau » sur la poutre. On passe dessous pour entrer.

Trois lieux en pierre claire, bois et émail bleu : **le salon**, **la piscine** (vue dans l'axe, puis un passage juste sous la surface, l'échelle à portée de main) et **la terrasse** au couchant, autour du feu.

| # | Où | Objet à toucher | Fiche |
|---|---|---|---|
| 1 | Salon | l'enseigne, la plaque « Entrer » | Accueil |
| 2 | Piscine, vue axiale | 3 lanternes flottantes | **Ma méthode** (Sensation, Expression, Application) |
| 3 | Piscine | chaise de maître-nageur | **Votre coach** |
| 4 | Piscine | 3 plots numérotés | **Pour qui ?** |
| 5 | **Sous l'eau** | échelle, matériel du cours | **Le premier cours** |
| 6 | Piscine | piles de 1, 2, 3 serviettes | **Tarifs** |
| 7 | Piscine | écran des messages | **Avis** |
| 8 | Piscine | bouée | **Questions** |
| 9 | Terrasse | salon autour du feu | **Réserver** |

- **La régie lumière.** À chaque étape, la lumière se pose sur l'objet dont on parle et le reste du lieu passe en pénombre (`light` et `dusk` dans `STATIONS`). Elle remplace les voiles et dégradés habituels.
- **La navigation est une ligne d'eau** : le dauphin du logo avance sur les flotteurs. Défilement, flèches, clavier, menu : tout mène aux mêmes neuf étapes.
- **Le dauphin vit sa vie.** Il nage, glisse, fait demi-tour, souffle, saute, se dresse pour regarder. On le touche : il part en vrille. On touche l'eau : il vient voir. Fiche ouverte, il se calme. L'eau du bassin répond au doigt et à la souris.
- **Les textes** : Emmy parle à la première personne dans les fiches ; la légende dit simplement ce qu'on regarde. Une fiche = une idée ; les fiches alternent bleu Majorelle et terre cuite.

## Le dauphin (`assets/js/dolphin.js`)

- **Un corps.** Neuf vertèbres : le buste décide, l'arrière suit le chemin déjà parcouru. Le dos se courbe dans les virages et s'arque dans les sauts.
- **Une physique.** Vitesse, élan, rayon de virage, roulis dans les courbes ; en l'air, seule la pesanteur (`G_AIR`, un peu adoucie). `LEAP_V` et `LEAP_PITCH` règlent la hauteur du saut.
- **Des envies.** `compose()` enchaîne nage, vrille, saut, repos et redressement. Il choisit où aller d'après ce que la caméra de l'étape montre, en évitant les parois, les lanternes et la légende (`low` / `lowM` dans `STATIONS`).
- **Une trace.** Gerbes, écume, ronds, sillage, bulles, souffle, ombre au fond. Vu d'en haut, il est peint avant l'eau, qui le réfracte à sa vraie profondeur.
- **Mouvements réduits :** il se repose à sa place, sans saut ni trajet.

## Les gestes (`assets/js/motion.js`)

Une seule idée : on touche, l'eau répond.

| Geste | Réponse |
|---|---|
| Presser une plaque ou un bouton | il s'enfonce, deux ondes (blanche, puis orange comme l'anneau du logo) partent du doigt |
| Survoler un bouton | l'eau monte dans la plaque |
| Changer d'étape | une vague court sur la ligne d'eau, le dauphin du logo saute |
| Toucher un objet du décor | il s'éclaire et rebondit sur son point d'appui |
| Passer sous l'enseigne | elle se balance |
| Ouvrir le menu | un anneau orange puis bleu s'ouvre depuis le bouton |
| Ouvrir une fiche | elle arrive comme une vague, puis le contenu dans l'ordre de lecture |
| Changer de durée ou de formule | le choix glisse, les prix comptent jusqu'au nouveau montant |
| Envoyer la demande | le bouton se remplit, l'anneau du logo se referme, le dauphin saute |

Tout s'éteint avec `prefers-reduced-motion`. Les prix animés sont masqués aux lecteurs d'écran, qui reçoivent directement le bon montant.

## Lancer en local

Les modules ES exigent un serveur (l'ouverture directe du fichier ne marche pas) :

```bash
cd projects/mylizaswim
python3 -m http.server 8000
# puis http://localhost:8000
```

Aucune dépendance à installer, aucune étape de build : three.js et la police sont auto-hébergés dans `vendor/` et `assets/fonts/` (aucun CDN, aucun appel à Google Fonts).

URL utiles :

- `?brouillon` : surligne ce qui reste à fournir.
- `?classique` : version sans 3D (aussi utilisée automatiquement sans WebGL, sans JavaScript, si le contexte 3D est perdu ou si le chargement bloque).
- `#tarifs`, `#coach`… : lien direct vers une fiche.

## Contenus

Les textes, tarifs, avis, FAQ et la photo d'Emmy viennent de l'ancienne version du site « Myliza Swim ». La photo de profil est celle fournie par Emmy en novembre 2026, recadrée en 4:3 (1200 × 900 px).

## À fournir avant la mise en ligne

- [ ] **Brancher le formulaire** : `assets/js/app.js` → `CONFIG.formEndpoint` (Formspree, Basin…). Sans ça, il prévient que c'est une démonstration et n'envoie rien. Si l'envoi échoue, la demande reste à l'écran avec un message d'erreur.
- [ ] **Numéro WhatsApp** d'Emmy : `CONFIG.whatsapp` (affiche le lien « Écrire à Emmy sur WhatsApp » avec la demande déjà rédigée).
- [ ] **Confirmer les tarifs** (`PRICES`) : forfait trio 10 × 30 min à 496 € (495 € suivrait la règle des -10 % des autres forfaits) ; acompte de 50 % partout ; cours chez vous = mêmes prix que l'heure, 1 h uniquement, chez les clients qui ont une piscine ; déplacement hors Bruxelles 10 € par km (aller simple ? à chaque cours, forfait compris ?)
- [ ] **Confirmer que les avis sont réels** et que les familles sont d'accord pour être citées.
- [ ] **Accord écrit des parents** pour les photos du bandeau de la fiche Avis (`assets/img/cours/`) : visages des enfants floutés et vérifiés un par un, sauf les enfants de l'ascenseur déjà masqués par un cœur. La photo du vestiaire n'a pas été retenue.
- [ ] Mentions légales + politique de confidentialité.
- [ ] Logo vectoriel d'origine (l'actuel a été vectorisé depuis une image).

## Structure

```
index.html               tout le contenu (référencement, lecteurs d'écran, version simple)
assets/css/style.css     feuille de style
assets/js/app.js         contenu : étapes, régie lumière, tarifs, réservation, menu, son
assets/js/motion.js      les gestes de l'interface
assets/js/dolphin.js     le dauphin : corps, nage, sauts, humeur
assets/js/scene-app.js   visite : caméra, défilement, plaques, dauphin, garde-fous
assets/js/world.js       moteur : décor, eau, reflets, dauphin, feu
assets/js/shaders.js     programmes graphiques
assets/world/            décor et lumière fabriqués dans Blender (maillages, cartes de lumière, reflets)
assets/tex/              matières (pierre, bois, zellige, feuillages, ciel, caustiques)
assets/models/           dauphin
assets/img/              logo, photos, images d'attente
assets/fonts/            League Spartan et Inter (licence OFL)
blender/                 scripts Blender : décor, cuisson, dauphin, logo
vendor/                  three.js r169 (MIT), décodeur meshoptimizer (MIT)
```

## Blender

Le décor entier est construit et éclairé dans Blender 5.3, utilisé comme module Python (`pip install bpy`), puis chargé tel quel par le site.

| Script | Rôle |
|---|---|
| `scene.py`, `kit.py` | architecture, mobilier, plantes, enseignes et projecteurs, en mètres, dans le repère du site |
| `build.py` | matières, aperçus (`preview`), cuisson (`bake`), reflets (`probes`) |
| `bake.py`, `oidn.py` | lumière directe et indirecte (Cycles), débruitée : cartes de lumière pour l'architecture, lumière par sommet pour les objets |
| `pack.py`, `pack.mjs` | maillages quantifiés et compressés (meshoptimizer), cartes WebP |
| `probe.py` | panoramas de reflets |
| `brand.py` | le mot MYLIZA SWIM redessiné proprement (SVG et enseignes) |
| `dolphin_mesh.py` | mise en forme du dauphin |
| `textures.py` | matières sans couture |
| `water.py` | vaguelettes de la surface (simulation d'océan) |

```bash
pip install bpy fonttools pillow scipy            # bpy 5.3 exige Python 3.13
export MLS_FONT=/chemin/inter600.ttf MLS_SIGN=/chemin/spartan700.ttf   # polices figées en TTF pour les lettres en relief
python blender/build.py preview /tmp/vues all
for z in salon hall pool terrasse; do python blender/build.py bake /tmp/cuisson $z 40 96; done
python blender/build.py probes /tmp/cuisson
python blender/pack.py /tmp/cuisson assets/world
node blender/pack.mjs /tmp/cuisson assets/world <dossier npm avec meshoptimizer>
python blender/probe.py /tmp/cuisson assets/world   # toujours après pack.mjs
```

Le maillage du dauphin et une partie des matières ont été générés avec Higgsfield (Tripo pour le dauphin), puis retravaillés dans Blender. Aucune photo d'Emmy ni d'élève n'a été envoyée à ce service.

## Choix de design

- **Typographie** : titres, plaques et boutons en League Spartan, la police libre la plus proche des lettres du logo ; texte courant dans la police du système (SF Pro sur Apple, Inter ailleurs). Les métriques verticales de League Spartan ont été retouchées pour que les capitales tombent au milieu des plaques.
- **Deux couleurs, deux rôles** : le bleu fait visiter (plaques, étapes), la terre cuite fait réserver (bouton du haut, dernière étape). Dans une fiche, le bouton est blanc.
- **Emmy dès l'entrée** : son portrait dans l'anneau du logo, à côté de la phrase d'accueil ; un appui ouvre sa fiche.
- **Traces d'un vrai cours** : claquettes d'enfant et lunettes près de l'échelle, sac au logo au bout du banc.
- **Plaques émaillées** : fond plein, filet intérieur, angles droits, comme les panneaux des anciennes piscines. Rien n'est arrondi, sauf l'anneau du logo.
- **Couleurs** : bleu Majorelle `#2F39DA`, orange `#D4713D`. Avec du texte blanc, l'orange du logo n'atteint pas le contraste AA (3,4:1) : les fiches orange utilisent une terre cuite plus profonde, `#A34719`.
- **Logo** : le petit « SWIM » a été redessiné plus lisible (`blender/brand.py`) ; les proportions de MYLIZA sont celles d'origine.
- **Garde-fous** : qualité adaptative si l'appareil rame, proposition (une seule fois) de la version sans 3D, bascule automatique si la 3D plante ou si un fichier manque.
- **Accessibilité** : navigation complète au clavier, mouvement réduit respecté, plaques et ligne d'eau en vrais boutons, contrastes AA.
