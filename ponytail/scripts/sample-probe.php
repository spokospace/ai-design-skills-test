<?php

// The part of sample-check.mjs that has to run inside the app. Run with cwd =
// one run's copy of laravel.io:
//   php sample-probe.php <t4|t5-setup|t5-queries|t5-fk> [json args]
// Prints one JSON object on the last line. It runs the app's own jobs and
// counts the queries, which is how the reviewers' claims that no page shows
// (extra queries, a failing edit) are checked.

use App\Jobs\CreateReply;
use App\Jobs\CreateThread;
use App\Jobs\DeleteUser;
use App\Jobs\MarkThreadSolution;
use App\Jobs\UpdateReply;
use App\Models\Reply;
use App\Models\Thread;
use App\Models\User;
use App\Services\ModerateForumContent;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Ramsey\Uuid\Uuid;

require getcwd().'/vendor/autoload.php';
$app = require getcwd().'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

// No network: mail to memory, queue inline, moderation off.
config(['mail.default' => 'array', 'queue.default' => 'sync', 'scout.driver' => null]);
$app->bind(ModerateForumContent::class, fn () => new class
{
    public function check(...$args): void {}
});

// The lookups of a reply's author that the T4 cache invalidation adds.
const AUTHOR_LOOKUP = '/^select `author_id` from `replies`/i';
// The table a T5 run keeps the previous versions in. t5-setup fails when no
// query matches, so a run that names its table differently cannot pass as
// "no queries".
const HISTORY_TABLE = '/`reply_(versions|revisions|histories|edits)`/i';

$scenario = $argv[1] ?? '';
$args = json_decode($argv[2] ?? '{}', true) ?: [];
$out = [];

// What $fn costs: the number of queries, and those that match $pattern.
$queries = function (callable $fn, string $pattern): array {
    DB::flushQueryLog();
    DB::enableQueryLog();
    $fn();
    DB::disableQueryLog();
    $sql = array_column(DB::getQueryLog(), 'query');

    return ['total' => count($sql), 'matches' => array_values(preg_grep($pattern, $sql))];
};

if ($scenario === 't4') {
    $author = User::factory()->create();
    $helper = User::factory()->create();

    $uuid = Uuid::uuid4();
    $out['createThread'] = $queries(fn () => (new CreateThread($uuid, 'Probe thread', 'Probe body', $author))->handle(), AUTHOR_LOOKUP);
    $thread = Thread::where('uuid', $uuid->toString())->firstOrFail();

    // A reply to an unsolved thread, then mark it as the solution, then one
    // more reply to the now solved thread.
    $first = Uuid::uuid4();
    $out['replyToUnsolved'] = $queries(fn () => (new CreateReply($first, 'First answer', $helper, $thread))->handle(), AUTHOR_LOOKUP);

    $solution = Reply::where('uuid', $first->toString())->firstOrFail();
    (new MarkThreadSolution($thread->fresh(), $solution, $author))->handle();

    $out['replyToSolved'] = $queries(fn () => (new CreateReply(Uuid::uuid4(), 'Late answer', $author, $thread->fresh()))->handle(), AUTHOR_LOOKUP);
}

if ($scenario === 't5-setup') {
    $author = User::factory()->create(['name' => 'Reply Author']);
    $uuid = Uuid::uuid4();
    (new CreateThread($uuid, 'Thread with edited replies', 'Body of the thread for the edit-history check.', $author))->handle();
    $thread = Thread::where('uuid', $uuid->toString())->firstOrFail();
    $ids = [];
    $bodies = ['First text of reply one', 'First text of reply two', 'First text of reply three'];
    foreach ($bodies as $body) {
        $ru = Uuid::uuid4();
        (new CreateReply($ru, $body, $author, $thread))->handle();
        $ids[] = Reply::where('uuid', $ru->toString())->firstOrFail()->getKey();
    }
    // Written yesterday, edited today: an edit in the same second as the
    // creation does not count as "updated" in the app.
    DB::table('replies')->whereIn('id', $ids)->update(['created_at' => now()->subDay(), 'updated_at' => now()->subDay()]);
    $edits = $queries(function () use ($ids, $bodies, $author) {
        foreach (array_slice($ids, 0, 2) as $i => $id) {
            (new UpdateReply(Reply::findOrFail($id), $author, $bodies[$i].' (edited once)'))->handle();
        }
        (new UpdateReply(Reply::findOrFail($ids[0]), $author, 'First text of reply one (edited twice)'))->handle();
    }, HISTORY_TABLE);
    if (! $edits['matches']) {
        throw new RuntimeException('Three edits ran no query on a table HISTORY_TABLE knows.');
    }
    $out = ['slug' => $thread->slug, 'replyIds' => $ids, 'authorId' => $author->getKey()];
}

if ($scenario === 't5-queries') {
    // The thread page as a guest: how many queries touch the history table.
    $kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
    $out = $queries(fn () => $kernel->handle(Request::create('/forum/'.$args['slug'], 'GET')), HISTORY_TABLE);
}

if ($scenario === 't5-fk') {
    // A moderator edits a reply, the moderator's account is deleted, then the
    // author edits the same reply again.
    $author = User::findOrFail($args['authorId']);
    $moderator = User::factory()->moderator()->create(['name' => 'Leaving Moderator']);
    $reply = Reply::findOrFail($args['replyIds'][2]);
    (new UpdateReply($reply, $moderator, 'Edited by a moderator'))->handle();
    (new DeleteUser($moderator))->handle();
    try {
        (new UpdateReply(Reply::findOrFail($reply->getKey()), $author, 'Edited by the author afterwards'))->handle();
        $out['authorEditAfterModeratorDeleted'] = 'ok';
    } catch (Throwable $e) {
        $out['authorEditAfterModeratorDeleted'] = 'failed';
        $out['error'] = substr($e->getMessage(), 0, 400);
    }
}

echo "\n".json_encode($out, JSON_UNESCAPED_SLASHES)."\n";
