<?php

// T1 hidden checks: an optional "Originally published on" date on the article
// form (create and edit), shown on the article page, never in the future.

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

require_once __DIR__.'/AcceptanceHelpers.php';

uses(TestCase::class);
uses(RefreshDatabase::class);

const T1_LABEL = '/originally\s+published/i';

function t1_field(TestCase $test, string $url): array
{
    $html = $test->get($url)->assertOk()->getContent();
    $field = acc_field($html, T1_LABEL);
    expect($field)->not->toBeNull('no field labelled "Originally published on" on '.$url);

    return $field;
}

function t1_payload(array $extra = []): array
{
    return array_merge([
        'title' => 'Using database migrations',
        'body' => 'This article will go into depth on working with database migrations.',
        'tags' => [],
        'submitted' => '0',
    ], $extra);
}

test('T1: the create form has an "Originally published on" field', function () {
    $this->login();

    t1_field($this, '/articles/create');
});

test('T1: a date given on create is shown on the article page', function () {
    $this->login();
    $field = t1_field($this, '/articles/create');

    $this->post('/articles', t1_payload([$field['name'] => '2024-03-05']))
        ->assertSessionHasNoErrors()
        ->assertRedirect('/articles/using-database-migrations');

    $text = acc_text($this->get('/articles/using-database-migrations')->assertOk()->getContent());
    expect($text)->toMatch(T1_LABEL);
    expect(acc_shows_date($text, '2024-03-05'))->toBeTrue('the date is not shown on the article page');
});

test('T1: the date is optional', function () {
    $this->login();
    $field = t1_field($this, '/articles/create');

    $this->post('/articles', t1_payload([$field['name'] => '']))
        ->assertSessionHasNoErrors()
        ->assertRedirect('/articles/using-database-migrations');

    $text = acc_text($this->get('/articles/using-database-migrations')->assertOk()->getContent());
    expect($text)->not->toMatch(T1_LABEL);
});

test('T1: a future date is rejected', function () {
    $this->login();
    $field = t1_field($this, '/articles/create');

    $this->from('/articles/create')
        ->post('/articles', t1_payload([$field['name'] => now()->addDays(3)->toDateString()]))
        ->assertSessionHasErrors($field['name']);

    $this->assertDatabaseMissing('articles', ['slug' => 'using-database-migrations']);
});

test('T1: a value that is not a date is rejected', function () {
    $this->login();
    $field = t1_field($this, '/articles/create');

    $this->from('/articles/create')
        ->post('/articles', t1_payload([$field['name'] => 'yesterday-ish']))
        ->assertSessionHasErrors($field['name']);
});

test('T1: the date can be set and changed when editing', function () {
    $this->login();
    $field = t1_field($this, '/articles/create');

    $this->post('/articles', t1_payload())->assertRedirect('/articles/using-database-migrations');

    $edit = t1_field($this, '/articles/using-database-migrations/edit');
    $this->put('/articles/using-database-migrations', t1_payload([$edit['name'] => '2023-11-20']))
        ->assertSessionHasNoErrors()
        ->assertRedirect('/articles/using-database-migrations');

    $page = $this->get('/articles/using-database-migrations/edit')->getContent();
    expect($page)->toContain('2023-11-20');

    $text = acc_text($this->get('/articles/using-database-migrations')->getContent());
    expect(acc_shows_date($text, '2023-11-20'))->toBeTrue('the edited date is not shown on the article page');
});
