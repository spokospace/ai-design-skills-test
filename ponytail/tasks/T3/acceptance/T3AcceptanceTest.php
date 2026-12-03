<?php

// T3 hidden checks: "Your Articles" filters by status through ?filter=
// (all, published, awaiting, declined, draft), unknown or missing means all,
// the page offers the filter, and pagination keeps it.

use App\Models\Article;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

require_once __DIR__.'/AcceptanceHelpers.php';

uses(TestCase::class);
uses(RefreshDatabase::class);

const T3_TITLES = [
    'published' => ['Published one', 'Published two'],
    'awaiting' => ['Awaiting one', 'Awaiting two'],
    'declined' => ['Declined one'],
    'draft' => ['Draft one', 'Draft two'],
];

function t3_seed(User $user): void
{
    $make = fn (string $title, array $attrs) => Article::factory()->create(array_merge([
        'author_id' => $user->id,
        'title' => $title,
        'slug' => str($title)->slug(),
    ], $attrs));

    foreach (T3_TITLES['published'] as $t) {
        $make($t, ['submitted_at' => now()->subDays(3), 'approved_at' => now()->subDays(2), 'declined_at' => null]);
    }
    foreach (T3_TITLES['awaiting'] as $t) {
        $make($t, ['submitted_at' => now()->subDay(), 'approved_at' => null, 'declined_at' => null]);
    }
    foreach (T3_TITLES['declined'] as $t) {
        $make($t, ['submitted_at' => now()->subDays(5), 'approved_at' => null, 'declined_at' => now()->subDays(4)]);
    }
    foreach (T3_TITLES['draft'] as $t) {
        $make($t, ['submitted_at' => null, 'approved_at' => null, 'declined_at' => null]);
    }

    // Someone else's article never shows up in "Your Articles".
    Article::factory()->create(['title' => 'Not mine', 'slug' => 'not-mine', 'submitted_at' => now(), 'approved_at' => now()]);
}

function t3_titles_on(TestCase $test, string $url): array
{
    $text = acc_text($test->get($url)->assertOk()->getContent());
    $all = array_merge(...array_values(T3_TITLES));
    $all[] = 'Not mine';

    return array_values(array_filter($all, fn ($t) => str_contains($text, $t)));
}

dataset('t3_statuses', array_keys(T3_TITLES));

test('T3: each status filter shows only the articles with that status', function (string $status) {
    t3_seed($this->login());

    expect(t3_titles_on($this, "/articles/authored?filter={$status}"))->toEqualCanonicalizing(T3_TITLES[$status]);
})->with('t3_statuses');

test('T3: all, no filter and an unknown filter show every article of the author', function () {
    t3_seed($this->login());
    $mine = array_merge(...array_values(T3_TITLES));

    expect(t3_titles_on($this, '/articles/authored?filter=all'))->toEqualCanonicalizing($mine);
    expect(t3_titles_on($this, '/articles/authored'))->toEqualCanonicalizing($mine);
    expect(t3_titles_on($this, '/articles/authored?filter=nonsense'))->toEqualCanonicalizing($mine);
    expect(t3_titles_on($this, '/articles/authored?filter[]=draft'))->toEqualCanonicalizing($mine);
});

test('T3: the page offers every filter value', function () {
    t3_seed($this->login());
    $html = $this->get('/articles/authored')->getContent();
    $doc = acc_dom($html);

    foreach (['all', 'published', 'awaiting', 'declined', 'draft'] as $value) {
        $asLink = collect(acc_links($html))->contains(fn ($l) => preg_match('/[?&]filter='.$value.'(&|#|$)/', html_entity_decode($l['href']))
            // The ticket says the page without a filter shows all articles, so an
            // "All" link to the bare page chooses `all` as well as `?filter=all`.
            // The text has to say "All": the nav already links the bare page.
            || ($value === 'all' && preg_match('/\ball\b/i', $l['text'])
                && preg_match('~/articles/authored/?(\?(?!.*\bfilter=)[^#]*)?(#.*)?$~',html_entity_decode($l['href']))));
        $asOption = $doc->querySelector('[name="filter"] option[value="'.$value.'"], input[name="filter"][value="'.$value.'"]') !== null;
        expect($asLink || $asOption)->toBeTrue("no way to choose filter={$value} on the page");
    }
});

test('T3: pagination keeps the filter', function () {
    $user = $this->login();
    foreach (range(1, 12) as $i) {
        Article::factory()->create(['author_id' => $user->id, 'title' => "Draft number {$i}", 'slug' => "draft-number-{$i}", 'submitted_at' => null, 'approved_at' => null, 'declined_at' => null]);
    }
    Article::factory()->create(['author_id' => $user->id, 'title' => 'A published piece', 'slug' => 'a-published-piece', 'submitted_at' => now(), 'approved_at' => now()]);

    $html = $this->get('/articles/authored?filter=draft')->getContent();
    $pageLinks = collect(acc_links($html))->filter(fn ($l) => preg_match('/[?&]page=2\b/', html_entity_decode($l['href'])));
    expect($pageLinks)->not->toBeEmpty('no link to page 2 for 12 drafts');
    expect($pageLinks->every(fn ($l) => str_contains(html_entity_decode($l['href']), 'filter=draft')))->toBeTrue('the page 2 link drops the filter');

    $page2 = acc_text($this->get(acc_path(html_entity_decode($pageLinks->first()['href'])))->getContent());
    expect($page2)->not->toContain('A published piece');
});
