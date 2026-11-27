export type Lang = 'react' | 'ts' | 'js' | 'python' | 'sql'

export interface Challenge {
  id: string
  lang: Lang
  title: string
  prompt: string
  starter: string
  /** Exact console output expected. Challenges without it are free-run examples. */
  expected?: string
  /** Hidden JS/TS assertions appended during Run; must print __HIDDEN_PASS__ to pass. */
  hiddenTest?: string
  /** Keywords to match and auto-complete a related roadmap topic on pass. */
  topicKeywords?: string[]
}

export const LANG_LABEL: Record<Lang, string> = {
  react: 'React (TSX)',
  ts: 'TypeScript',
  js: 'JavaScript',
  python: 'Python',
  sql: 'SQL',
}

export const challenges: Challenge[] = [
  {
    id: 'react-counter', lang: 'react', title: 'Counter',
    topicKeywords: ['react', 'state', 'hooks'],
    prompt: 'A starter React component using state. Edit it and press Run.',
    starter: `import { useState } from 'react'

export default function App() {
  const [count, setCount] = useState(0)
  return (
    <div style={{ fontFamily: 'system-ui', padding: 16 }}>
      <h2>Counter</h2>
      <button onClick={() => setCount(count + 1)}>Clicked {count} times</button>
    </div>
  )
}
`,
  },
  {
    id: 'react-todo', lang: 'react', title: 'Todo list',
    topicKeywords: ['react', 'forms', 'list'],
    prompt: 'Controlled input, list rendering and removing items. Try adding a "mark done" toggle.',
    starter: `import { useState } from 'react'

type Todo = { id: number; text: string }

export default function App() {
  const [todos, setTodos] = useState<Todo[]>([])
  const [text, setText] = useState('')

  const add = () => {
    if (!text.trim()) return
    setTodos([...todos, { id: Date.now(), text: text.trim() }])
    setText('')
  }

  return (
    <div style={{ fontFamily: 'system-ui', padding: 16, maxWidth: 360 }}>
      <h2>Todos</h2>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="New task" />
      <button onClick={add}>Add</button>
      <ul>
        {todos.map((t) => (
          <li key={t.id}>
            {t.text} <button onClick={() => setTodos(todos.filter((x) => x.id !== t.id))}>x</button>
          </li>
        ))}
      </ul>
    </div>
  )
}
`,
  },
  {
    id: 'ts-fizzbuzz', lang: 'ts', title: 'FizzBuzz',
    topicKeywords: ['typescript', 'javascript', 'fundamentals'],
    prompt: 'Print the numbers 1 to 15, one per line. Multiples of 3 print "Fizz", multiples of 5 print "Buzz", multiples of both print "FizzBuzz".',
    starter: `function fizzBuzz(n: number): string[] {
  const out: string[] = []
  // your code here
  return out
}

fizzBuzz(15).forEach((line) => console.log(line))
`,
    expected: '1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz',
    hiddenTest: `
const fb30 = fizzBuzz(30);
if (fb30.length === 30 && fb30[29] === 'FizzBuzz' && fb30[14] === 'FizzBuzz' && fb30[4] === 'Buzz') console.log('__HIDDEN_PASS__');
else console.log('__HIDDEN_FAIL__: fizzBuzz(30) check failed');
`,
  },
  {
    id: 'ts-twosum', lang: 'ts', title: 'Two Sum',
    topicKeywords: ['algorithms', 'data structures', 'arrays', 'hash'],
    prompt: 'Return the indices of the two numbers that add up to the target. Includes hidden edge-case tests.',
    starter: `function twoSum(nums: number[], target: number): [number, number] | [] {
  // hint: a Map from value to index gives O(n)
  return []
}

console.log(twoSum([2, 7, 11, 15], 9))
`,
    expected: '[0,1]',
    hiddenTest: `
const a = twoSum([3, 2, 4], 6);
const b = twoSum([3, 3], 6);
if (JSON.stringify(a) === '[1,2]' && JSON.stringify(b) === '[0,1]') console.log('__HIDDEN_PASS__');
else console.log('__HIDDEN_FAIL__: failed on [3,2,4] or [3,3]');
`,
  },
  {
    id: 'ts-palindrome', lang: 'ts', title: 'Valid Palindrome',
    topicKeywords: ['strings', 'algorithms', 'typescript'],
    prompt: 'Return true if s is a palindrome ignoring case and non-alphanumeric characters. Includes hidden tests.',
    starter: `function isPalindrome(s: string): boolean {
  // your code here
  return false
}

console.log(isPalindrome('A man, a plan, a canal: Panama'))
`,
    expected: 'true',
    hiddenTest: `
if (isPalindrome('race a car') === false && isPalindrome(' ') === true && isPalindrome('0P') === false) console.log('__HIDDEN_PASS__');
else console.log('__HIDDEN_FAIL__: failed on hidden cases');
`,
  },
  {
    id: 'ts-wordcount', lang: 'ts', title: 'Word count',
    topicKeywords: ['typescript', 'objects', 'maps'],
    prompt: 'Count how often each word appears. For "the cat the" print {"the":2,"cat":1}.',
    starter: `function wordCount(text: string): Record<string, number> {
  const counts: Record<string, number> = {}
  // your code here
  return counts
}

console.log(wordCount('the cat the'))
`,
    expected: '{"the":2,"cat":1}',
    hiddenTest: `
const wc = wordCount('a b a a');
if (wc.a === 3 && wc.b === 1) console.log('__HIDDEN_PASS__');
else console.log('__HIDDEN_FAIL__: failed on "a b a a"');
`,
  },
  {
    id: 'js-reverse', lang: 'js', title: 'Reverse words',
    topicKeywords: ['javascript', 'strings'],
    prompt: 'Reverse the order of words in a sentence. "the sky is blue" becomes "blue is sky the".',
    starter: `function reverseWords(s) {
  // your code here
  return s
}

console.log(reverseWords('the sky is blue'))
`,
    expected: 'blue is sky the',
    hiddenTest: `
if (reverseWords('  hello   world  ') === 'world hello') console.log('__HIDDEN_PASS__');
else console.log('__HIDDEN_FAIL__: handle extra spaces');
`,
  },
  {
    id: 'js-flatten', lang: 'js', title: 'Flatten array',
    topicKeywords: ['javascript', 'recursion', 'arrays'],
    prompt: 'Flatten a nested array of arbitrary depth without Array.prototype.flat. Includes hidden tests.',
    starter: `function flatten(arr) {
  // your code here
  return []
}

console.log(flatten([1, [2, [3, 4]], 5]))
`,
    expected: '[1,2,3,4,5]',
    hiddenTest: `
if (JSON.stringify(flatten([[1], [[2, 3]], []])) === '[1,2,3]') console.log('__HIDDEN_PASS__');
else console.log('__HIDDEN_FAIL__: failed on nested empty/array cases');
`,
  },
  {
    id: 'js-async', lang: 'js', title: 'Async / await',
    topicKeywords: ['async', 'promises', 'javascript'],
    prompt: 'Free run: top-level await works. Change the delay and watch the output order.',
    starter: `const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log('start')
await sleep(300)
console.log('after 300 ms')
const data = await Promise.all([1, 2, 3].map(async (n) => n * 2))
console.log(data)
`,
  },
  {
    id: 'python-twosum', lang: 'python', title: 'Python: Two Sum',
    topicKeywords: ['python', 'algorithms'],
    prompt: 'Runs in an isolated container runner (CODE_RUNNER_URL). Print [0, 1] for nums=[2,7,11,15], target=9.',
    starter: `def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
    return []

print(two_sum([2, 7, 11, 15], 9))
`,
    expected: '[0, 1]',
  },
  {
    id: 'sql-top-earners', lang: 'sql', title: 'SQL: Group & Aggregate',
    topicKeywords: ['sql', 'databases', 'analytics'],
    prompt: 'Runs in an isolated SQLite runner (CODE_RUNNER_URL). Query total spend per user.',
    starter: `CREATE TABLE orders (user_id INT, amount INT);
INSERT INTO orders VALUES (1, 200), (1, 150), (2, 400);
SELECT user_id, SUM(amount) AS total FROM orders GROUP BY user_id ORDER BY total DESC;
`,
    expected: '2|400\n1|350',
  },
]
