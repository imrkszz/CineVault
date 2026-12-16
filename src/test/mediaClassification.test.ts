import { describe, expect, it } from 'vitest';
import { classifyAnimeFormat, classifyTmdbMedia } from '../services/mediaApi';

describe('Media Category Classification (4 separated categories)', () => {
  it('separates anime series vs anime movies from AniList/Jikan formats', () => {
    expect(classifyAnimeFormat('TV')).toBe('anime');
    expect(classifyAnimeFormat('OVA')).toBe('anime');
    expect(classifyAnimeFormat('ONA')).toBe('anime');
    expect(classifyAnimeFormat('MOVIE')).toBe('anime_movie');
    expect(classifyAnimeFormat('movie')).toBe('anime_movie');
  });

  it('classifies TMDB live-action and Japanese animation into the 4 categories', () => {
    expect(
      classifyTmdbMedia({
        mediaType: 'movie',
        genreIds: [878, 12],
        originalLanguage: 'en',
      })
    ).toBe('movie');

    expect(
      classifyTmdbMedia({
        mediaType: 'tv',
        genreIds: [18, 80],
        originalLanguage: 'en',
      })
    ).toBe('series');

    expect(
      classifyTmdbMedia({
        mediaType: 'movie',
        genreIds: [16, 14],
        originalLanguage: 'ja',
      })
    ).toBe('anime_movie');

    expect(
      classifyTmdbMedia({
        mediaType: 'tv',
        genreIds: [16, 10759],
        originalLanguage: 'ja',
        originCountry: ['JP'],
      })
    ).toBe('anime');
  });
});
