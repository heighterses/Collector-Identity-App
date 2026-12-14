import re
from collections import Counter
from datetime import datetime


MATURITY_STATES = ('Early', 'Emerging', 'Strengthening', 'Persistent', 'Fading')


def slugify_trait(label: str) -> str:
    text = (label or '').strip().lower()
    text = re.sub(r'[^a-z0-9]+', '-', text).strip('-')
    return text or 'trait'


def default_trait_reason(label: str, trait_type: str = 'chip', artwork_title: str = None, reflection_excerpt: str = None) -> str:
    """
    Produces a grounded, non-diagnostic fallback source caption for traits that
    predate per-trait LLM reasons or come from the ML embedding scorer.
    """
    clean_label = (label or '').strip()
    art_ref = f'“{artwork_title}”' if artwork_title else 'this work'

    if reflection_excerpt:
        # Look for a sentence in the reflection that mentions any significant word of the trait.
        words = [w for w in re.findall(r'[a-zA-Z]{4,}', clean_label.lower())]
        sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', reflection_excerpt.strip()) if s.strip()]
        for sent in sentences:
            low = sent.lower()
            if any(w in low for w in words):
                snippet = sent if len(sent) <= 155 else sent[:152].rsplit(' ', 1)[0] + '…'
                return f'Noticed in {art_ref}: “{snippet}”'

    if trait_type == 'slider':
        return f'Measured from the emotional cadence and phrasing of your reflection on {art_ref}.'

    return f'Surfaced as a recurring quality in your reflection on {art_ref}.'


def _compute_state_at_step(
    appearances_so_far: int,
    confirmed_so_far: int,
    total_templates_so_far: int,
    recent_confirmed: int,
    older_confirmed: int,
    has_resonated: bool,
    has_refined: bool,
    latest_rejected: bool,
    appeared_in_latest: bool,
) -> str:
    """
    Deterministic 5-state maturity machine:
      Early -> Emerging -> Strengthening -> Persistent -> Fading
    """
    if latest_rejected and confirmed_so_far == 0:
        return 'Fading'

    # Fading: appeared earlier in the archive, absent in the recent half (with >= 3 works)
    if total_templates_so_far >= 3 and older_confirmed > 0 and recent_confirmed == 0:
        return 'Fading'

    # Persistent: strong sustained presence spanning earlier and recent works
    ratio = confirmed_so_far / max(total_templates_so_far, 1)
    if (confirmed_so_far >= 3 and ratio >= 0.5 and older_confirmed >= 1) or (
        total_templates_so_far == 2 and confirmed_so_far == 2 and has_resonated
    ):
        return 'Persistent'

    # Strengthening: momentum growing in recent works or reinforced by explicit feedback
    if (
        (confirmed_so_far >= 2 and recent_confirmed > older_confirmed)
        or (confirmed_so_far >= 2 and (has_resonated or has_refined) and appeared_in_latest)
        or (confirmed_so_far >= 3 and recent_confirmed > 0)
    ):
        return 'Strengthening'

    # Emerging: beginning to recur or explicitly affirmed early on
    if confirmed_so_far >= 2 or (confirmed_so_far == 1 and (has_resonated or has_refined)):
        return 'Emerging'

    # Early: first appearance / early signal
    return 'Early'


class TraitStateService:
    """
    Computes the 5-state trait maturity machine (Early, Emerging, Strengthening,
    Persistent, Fading), state transition trails, per-trait source/reason captions,
    and full editorial Trait Detail dossiers across a user's archive.
    """

    def build_trait_catalog(self, templates, artworks_by_id=None, reflections_by_artwork=None, edit_events=None):
        """
        Accepts ORM IdentityTemplate objects (or dicts) ordered chronologically.
        Returns a list of rich trait dossier dicts ordered by maturity & recency.
        """
        artworks_by_id = artworks_by_id or {}
        reflections_by_artwork = reflections_by_artwork or {}
        edit_events = edit_events or []

        # Normalize templates to chronological dicts
        norm_templates = []
        for tpl in templates:
            d = tpl.to_dict() if hasattr(tpl, 'to_dict') else dict(tpl)
            norm_templates.append(d)
        norm_templates.sort(key=lambda t: t.get('created_at') or '')

        if not norm_templates:
            return []

        # Group EditEvents by lowercased label
        edits_by_key = {}
        for ev in edit_events:
            ev_d = ev.to_dict() if hasattr(ev, 'to_dict') else dict(ev)
            key = (ev_d.get('trait_label') or '').strip().lower()
            if key:
                edits_by_key.setdefault(key, []).append(ev_d)

        # Track each trait across templates
        # key -> metadata accumulator
        records = {}
        co_occurrence = {}

        for tpl_idx, tpl in enumerate(norm_templates):
            art_id = tpl.get('artwork_id')
            art = artworks_by_id.get(art_id) if art_id else None
            art_dict = art.to_dict() if (art and hasattr(art, 'to_dict')) else (art or {})
            art_title = art_dict.get('title') or (f'Work #{tpl_idx + 1}' if art_id else f'Identity v{tpl.get("version", tpl_idx + 1)}')

            refl = reflections_by_artwork.get(art_id) if art_id else None
            refl_content = (refl.content if hasattr(refl, 'content') else (refl.get('content') if isinstance(refl, dict) else '')) or ''
            refl_excerpt = refl_content[:260].strip() if refl_content else ''

            tpl_traits = tpl.get('traits') or []
            seen_in_tpl = []

            for tr in tpl_traits:
                ttype = tr.get('trait_type') or tr.get('type')
                if ttype not in ('chip', 'slider'):
                    continue
                label = (tr.get('label') or '').strip()
                if not label or label.lower() == 'core identity':
                    continue
                key = label.lower()
                seen_in_tpl.append((key, label))

                reason = (tr.get('reason') or '').strip() or default_trait_reason(
                    label, ttype, art_title, refl_excerpt
                )

                rec = records.setdefault(key, {
                    'key': key,
                    'slug': slugify_trait(label),
                    'label': label,
                    'trait_type': ttype,
                    'occurrences': [],
                })
                # Keep the latest user-facing casing
                rec['label'] = label
                rec['slug'] = slugify_trait(label)

                rec['occurrences'].append({
                    'tpl_idx': tpl_idx,
                    'template_id': tpl.get('id'),
                    'version': tpl.get('version'),
                    'date': tpl.get('created_at'),
                    'artwork_id': art_id,
                    'artwork_title': art_title,
                    'image_url': art_dict.get('image_url'),
                    'artwork_type': art_dict.get('artwork_type', 'image'),
                    'trait_id': tr.get('id'),
                    'label': label,
                    'value': str(tr.get('value')) if tr.get('value') is not None else '',
                    'trait_type': ttype,
                    'is_confirmed': tr.get('is_confirmed', True) is not False,
                    'reason': reason,
                    'feedback_status': tr.get('feedback_status') or ('resonated' if tr.get('is_confirmed', True) and tr.get('feedback_status') == 'resonated' else ('rejected' if tr.get('is_confirmed') is False else 'pending')),
                    'feedback_note': tr.get('feedback_note'),
                    'reflection_excerpt': refl_excerpt,
                })

            # Co-occurrence counts within this template
            unique_keys = list({k for k, _ in seen_in_tpl})
            for k in unique_keys:
                bucket = co_occurrence.setdefault(k, Counter())
                for other in unique_keys:
                    if other != k:
                        bucket[other] += 1

        total_templates = len(norm_templates)
        catalog = []

        for key, rec in records.items():
            occs = rec['occurrences']
            transitions = []
            prev_state = None

            # Walk chronologically across each template where the trait appeared (plus final archive check for Fading)
            checkpoints = sorted({o['tpl_idx'] for o in occs} | {total_templates - 1})
            for step_idx in checkpoints:
                step_count = step_idx + 1
                mid = max(1, step_count // 2)
                so_far = [o for o in occs if o['tpl_idx'] <= step_idx]
                confirmed_so_far = [o for o in so_far if o['is_confirmed']]
                older_conf = [o for o in confirmed_so_far if o['tpl_idx'] < mid]
                recent_conf = [o for o in confirmed_so_far if o['tpl_idx'] >= mid]

                has_resonated = any(o.get('feedback_status') == 'resonated' for o in so_far)
                has_refined = any(o.get('feedback_status') == 'refined' for o in so_far)
                latest_occ = so_far[-1] if so_far else None
                latest_rejected = bool(latest_occ and (not latest_occ['is_confirmed'] or latest_occ.get('feedback_status') == 'rejected'))
                appeared_here = any(o['tpl_idx'] == step_idx and o['is_confirmed'] for o in so_far)

                state = _compute_state_at_step(
                    appearances_so_far=len(so_far),
                    confirmed_so_far=len(confirmed_so_far),
                    total_templates_so_far=step_count,
                    recent_confirmed=len(recent_conf),
                    older_confirmed=len(older_conf),
                    has_resonated=has_resonated,
                    has_refined=has_refined,
                    latest_rejected=latest_rejected,
                    appeared_in_latest=appeared_here,
                )

                if state != prev_state:
                    occ_here = next((o for o in reversed(so_far) if o['tpl_idx'] == step_idx), latest_occ)
                    transitions.append({
                        'state': state,
                        'date': norm_templates[step_idx].get('created_at'),
                        'artwork_id': occ_here.get('artwork_id') if occ_here else None,
                        'artwork_title': occ_here.get('artwork_title') if occ_here else None,
                        'reason': (
                            'Absent from your most recent works.'
                            if state == 'Fading' and not latest_rejected
                            else (occ_here.get('reason') if occ_here else '')
                        ),
                    })
                    prev_state = state

            current_state = transitions[-1]['state'] if transitions else 'Early'
            previous_state = transitions[-2]['state'] if len(transitions) >= 2 else None
            confirmed_occs = [o for o in occs if o['is_confirmed']]
            latest = occs[-1]

            # Build concise editorial summary caption explaining why it's in this state
            state_caption = self._build_state_caption(
                current_state, len(confirmed_occs), total_templates, latest
            )

            # Slider intensity history if applicable
            intensity_history = []
            for o in occs:
                if o['trait_type'] == 'slider':
                    try:
                        intensity_history.append({
                            'date': o['date'],
                            'artwork_id': o['artwork_id'],
                            'artwork_title': o['artwork_title'],
                            'value': round(float(o['value']), 2),
                        })
                    except (TypeError, ValueError):
                        pass

            catalog.append({
                'slug': rec['slug'],
                'label': rec['label'],
                'trait_type': latest['trait_type'],
                'state': current_state,
                'previous_state': previous_state,
                'transitions': transitions,
                'reason': latest['reason'],
                'state_caption': state_caption,
                'count': len(confirmed_occs),
                'total_appearances': len(occs),
                'total_works': total_templates,
                'first_seen': occs[0]['date'],
                'last_seen': latest['date'],
                'is_confirmed': latest['is_confirmed'],
                'feedback_status': latest['feedback_status'],
                'feedback_note': latest['feedback_note'],
                'latest_trait_id': latest['trait_id'],
                'latest_artwork_id': latest['artwork_id'],
                'artwork_ids': [o['artwork_id'] for o in occs if o['artwork_id']],
                'occurrences': list(reversed(occs)),
                'intensity_history': intensity_history,
                'edit_history': sorted(
                    edits_by_key.get(key, []),
                    key=lambda e: e.get('created_at') or '',
                    reverse=True,
                ),
                '_co_keys': [k for k, _ in co_occurrence.get(key, Counter()).most_common(5)],
            })

        # Resolve related trait metadata cleanly
        by_key = {item['label'].lower(): item for item in catalog}
        for item in catalog:
            related = []
            for ck in item.pop('_co_keys', []):
                other = by_key.get(ck)
                if other:
                    related.append({
                        'slug': other['slug'],
                        'label': other['label'],
                        'state': other['state'],
                        'count': other['count'],
                    })
            item['related_traits'] = related

        state_rank = {
            'Persistent': 0,
            'Strengthening': 1,
            'Emerging': 2,
            'Early': 3,
            'Fading': 4,
        }
        catalog.sort(key=lambda x: (state_rank.get(x['state'], 9), -x['count'], x['label'].lower()))
        return catalog

    def _build_state_caption(self, state: str, confirmed_count: int, total_works: int, latest_occ: dict) -> str:
        work_word = 'work' if confirmed_count == 1 else 'works'
        if state == 'Persistent':
            return f'Present across {confirmed_count} of {total_works} works — a steady thread in your archive.'
        if state == 'Strengthening':
            return f'Growing stronger across your recent works ({confirmed_count} {work_word} so far).'
        if state == 'Emerging':
            if latest_occ.get('feedback_status') in ('resonated', 'refined'):
                return f'Confirmed by you and beginning to take shape ({confirmed_count} {work_word}).'
            return f'Beginning to recur across {confirmed_count} of {total_works} works.'
        if state == 'Fading':
            if not latest_occ.get('is_confirmed'):
                return 'Marked as not quite fitting — lowered in weight for future readings.'
            return 'Appeared in earlier works, though quieter in your recent additions.'
        return f'Early signal noticed in {latest_occ.get("artwork_title") or "your archive"}.'

    def find_trait_detail(self, catalog: list, trait_key: str):
        needle = (trait_key or '').strip().lower()
        if not needle:
            return None
        needle_slug = slugify_trait(needle)
        for item in catalog:
            if (
                item['slug'] == needle
                or item['slug'] == needle_slug
                or item['label'].lower() == needle
                or item['latest_trait_id'] == trait_key
                or any(o.get('trait_id') == trait_key for o in item.get('occurrences', []))
            ):
                return item
        return None

    def build_what_changed(
        self,
        action: str,
        before_trait: dict,
        after_trait: dict,
        before_state_info: dict = None,
        after_state_info: dict = None,
        user_note: str = None,
    ) -> dict:
        """
        Builds the structured confirmation payload for OSCILL's
        "Confirming What Changed" screen after a user clicks:
          - Yes, this resonates ('resonate')
          - Not quite ('reject')
          - Tell OSCILL more ('refine')
        """
        old_label = before_trait.get('label', '')
        new_label = after_trait.get('label', '')
        old_reason = before_trait.get('reason') or ''
        new_reason = after_trait.get('reason') or ''
        old_state = (before_state_info or {}).get('state') or 'Early'
        new_state = (after_state_info or {}).get('state') or old_state
        state_changed = old_state != new_state

        changes = []
        if action == 'resonate':
            headline = 'Noted — this resonates with you.'
            summary = f'OSCILL confirmed “{new_label}” in your Identity and weighted it more strongly for future reflections.'
            changes.append(f'Confirmed “{new_label}” in your active Identity')
            if state_changed:
                changes.append(f'Maturity moved from {old_state} → {new_state}')
            else:
                changes.append(f'Current maturity: {new_state}')
        elif action == 'reject':
            headline = 'Understood — OSCILL stepped this back.'
            summary = f'“{new_label}” has been removed from your confirmed Identity and will carry lower confidence going forward.'
            changes.append(f'Excluded “{new_label}” from your confirmed Identity')
            if state_changed:
                changes.append(f'Maturity adjusted from {old_state} → {new_state}')
            if user_note:
                changes.append('Saved your correction note to guide future readings')
        else:
            headline = 'OSCILL updated this reading with your words.'
            summary = f'Your perspective reshaped how “{new_label}” is described and remembered across your archive.'
            if old_label != new_label:
                changes.append(f'Renamed from “{old_label}” to “{new_label}”')
            if old_reason != new_reason and new_reason:
                changes.append('Updated the source caption with your nuance')
            if state_changed:
                changes.append(f'Maturity moved from {old_state} → {new_state}')
            if user_note:
                changes.append('Saved your note to this trait’s history')

        return {
            'action': action,
            'headline': headline,
            'summary': summary,
            'trait_slug': slugify_trait(new_label),
            'state_changed': state_changed,
            'before': {
                'label': old_label,
                'reason': old_reason,
                'state': old_state,
                'is_confirmed': before_trait.get('is_confirmed', True),
            },
            'after': {
                'label': new_label,
                'reason': new_reason,
                'state': new_state,
                'is_confirmed': after_trait.get('is_confirmed', True),
            },
            'changes': changes,
            'user_note': user_note or None,
            'confirmed_at': datetime.utcnow().isoformat() + 'Z',
        }


trait_state_service = TraitStateService()
