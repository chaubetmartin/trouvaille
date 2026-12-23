# Trouvaille

Scrolle pour découvrir de nouveaux sons proches de tes playlists Spotify.

- Tu coches les playlists à explorer, ou tu ajoutes des artistes à la main (sans compte Spotify).
- Le fond est un feu de cheminée animé (`fire.js`), que l’on peut figer dans « Mes goûts ».
- Chaque écran joue un extrait de 30 secondes. Les titres déjà dans les playlists cochées sont écartés.
- « Garder » ajoute le titre à tes trouvailles et, si Spotify est relié, à tes titres likés.

## Mettre en ligne (gratuit)

Site statique, sans installation : dans le dépôt GitHub, Settings > Pages > « Deploy from a branch » > `main` > `/ (root)`.
Sur le plan gratuit, Pages demande un dépôt public.

## Relier Spotify

Spotify exige que le propriétaire de l'appli ait Premium. Il peut inviter jusqu'à 5 autres comptes.

1. Sur https://developer.spotify.com/dashboard, « Create app », coche « Web API ».
2. Dans « Redirect URIs », mets l'adresse exacte du site, avec le `/` final.
3. Copie le « Client ID » dans `config.js`. Le « Client secret » ne doit jamais être publié.
4. Pour un ami : ajoute son compte dans « User Management ».

## Fonctionnement

Spotify a fermé ses recommandations aux nouvelles applis. Les artistes proches, extraits et pochettes viennent donc de l'API publique de Deezer (usage non commercial). Chaque proposition part d'un seul son de la playlist, chacun à son tour. Avec une clé Last.fm dans `config.js`, on cherche des sons proches de ce titre précis, sinon des artistes proches du sien. Tout est enregistré dans le navigateur, il n'y a pas de serveur.
