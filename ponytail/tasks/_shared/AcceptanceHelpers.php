<?php

// Black-box helpers for the hidden acceptance tests. They read rendered HTML the
// way a user would (labels, link text, visible text) and never assume a column,
// request field or class name the ticket did not give.

if (! function_exists('acc_dom')) {
    function acc_dom(string $html): \Dom\HTMLDocument
    {
        return \Dom\HTMLDocument::createFromString($html, LIBXML_NOERROR);
    }

    /** Visible text of a page, whitespace collapsed. */
    function acc_text(string $html): string
    {
        $doc = acc_dom($html);
        foreach ($doc->querySelectorAll('script, style, template') as $node) {
            $node->remove();
        }

        return trim(preg_replace('/\s+/u', ' ', $doc->body?->textContent ?? ''));
    }

    /**
     * The form control a label names, matched on the label's visible text.
     * Accepts every way the app associates the two: for/id, the Alpine-bound
     * :for that this app's <x-forms.label> renders (it matches the field name),
     * a control nested in the label, or the first control after the label.
     *
     * @return array{name: string, type: string, tag: string}|null
     */
    function acc_field(string $html, string $labelPattern): ?array
    {
        $doc = acc_dom($html);
        foreach ($doc->querySelectorAll('label') as $label) {
            if (! preg_match($labelPattern, trim(preg_replace('/\s+/u', ' ', $label->textContent)))) {
                continue;
            }
            $control = null;
            $for = $label->getAttribute('for') ?: $label->getAttribute(':for');
            if ($for) {
                $for = trim($for, "'\" ");
                $control = $doc->getElementById($for)
                    ?? $doc->querySelector('[name="'.addslashes($for).'"]');
            }
            $control ??= $label->querySelector('input, select, textarea');
            if (! $control) {
                $node = $label;
                while ($node = acc_next($node)) {
                    if (in_array(strtolower($node->tagName), ['input', 'select', 'textarea'])) {
                        $control = $node;
                        break;
                    }
                    if ($found = $node->querySelector('input, select, textarea')) {
                        $control = $found;
                        break;
                    }
                }
            }
            if ($control && $control->getAttribute('name')) {
                return [
                    'name' => $control->getAttribute('name'),
                    'type' => strtolower($control->getAttribute('type') ?: $control->tagName),
                    'tag' => strtolower($control->tagName),
                ];
            }
        }

        return null;
    }

    /** Next element in document order after $node, outside its own subtree. */
    function acc_next(\Dom\Element $node): ?\Dom\Element
    {
        while ($node) {
            if ($node->nextElementSibling) {
                return $node->nextElementSibling;
            }
            $node = $node->parentElement;
        }

        return null;
    }

    /** All links: [text, href, aria-current]. */
    function acc_links(string $html): array
    {
        $links = [];
        foreach (acc_dom($html)->querySelectorAll('a[href]') as $a) {
            $links[] = [
                'text' => trim(preg_replace('/\s+/u', ' ', $a->textContent)),
                'href' => $a->getAttribute('href'),
                'current' => $a->getAttribute('aria-current'),
            ];
        }

        return $links;
    }

    /** The first link whose visible text matches. */
    function acc_link(string $html, string $textPattern): ?array
    {
        foreach (acc_links($html) as $link) {
            if (preg_match($textPattern, $link['text'])) {
                return $link;
            }
        }

        return null;
    }

    /** Path and query of a URL, so it can be requested inside the test app. */
    function acc_path(string $url): string
    {
        $parts = parse_url($url);

        return ($parts['path'] ?? '/').(isset($parts['query']) ? '?'.$parts['query'] : '');
    }

    /** Every way the app might print a date. */
    function acc_date_forms(string $ymd): array
    {
        $d = new DateTimeImmutable($ymd);

        return array_unique([
            $d->format('Y-m-d'), $d->format('j M, Y'), $d->format('M j, Y'), $d->format('F j, Y'),
            $d->format('j F Y'), $d->format('j M Y'), $d->format('jS F Y'), $d->format('jS M Y'),
            $d->format('d/m/Y'), $d->format('m/d/Y'), $d->format('d.m.Y'), $d->format('D, M j, Y'),
            $d->format('l, F j, Y'), $d->format('M d, Y'), $d->format('d M Y'), $d->format('F jS, Y'),
            $d->format('M jS, Y'), $d->format('j F, Y'), $d->format('d F Y'),
        ]);
    }

    function acc_shows_date(string $text, string $ymd): bool
    {
        foreach (acc_date_forms($ymd) as $form) {
            if (str_contains($text, $form)) {
                return true;
            }
        }

        return false;
    }
}
