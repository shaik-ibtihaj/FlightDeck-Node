export const sampleDownloads=`<p><a class="button" href="/template.csv" download>Download CSV template with 2 examples</a></p>
<p><a class="button" href="/sample.csv" download>Download AFCAT-style practice paper (30 questions, CSV)</a></p>
<p><a class="button" href="/mixed-question-paper.zip" download>Download Mixed Question Paper – 30 Questions (ZIP)</a></p>`;

export const uploadHelp=`<details class="upload-help">
 <summary>How to prepare and upload question papers</summary>
 <h3>CSV for text-only papers</h3>
 <ol>
  <li>Start a spreadsheet with columns <code>question,A,B,C,D,answer</code>. Add <code>explanation</code> if you want a solution to appear in the result review.</li>
  <li>Put one complete question on each row and one distinct choice in each of the A–D columns. Put only the correct letter in <code>answer</code>.</li>
  <li>Save as a UTF-8 comma-separated CSV. If you edit the file in a text editor, put double quotes around cells that contain commas, quotation marks, or line breaks. Double any quotation marks inside a quoted cell.</li>
 </ol>
 <p>This is a complete CSV with one question.</p>
 <pre>question,A,B,C,D,answer,explanation
What is 12 divided by 3?,2,3,4,6,C,12 divided by 3 equals 4.</pre>
 <h3>ZIP for papers with images</h3>
 <ol>
  <li>Prepare one CSV using the same columns. Add <code>question_image</code> for prompt diagrams and <code>option_a_image</code>, <code>option_b_image</code>, <code>option_c_image</code>, and <code>option_d_image</code> as needed for answer figures.</li>
  <li>Put the images directly inside a folder named <code>images</code>. Use still PNG, JPEG (.jpg or .jpeg), or WebP files. Use simple names and match the spelling and letter case in the CSV.</li>
  <li>Enter paths such as <code>images/prompt.png</code> and <code>images/choice-a.png</code> in the corresponding cells. For an image-only option, leave its A–D text cell empty and fill its image cell. For an option that combines text and a figure, fill both cells. For text-only options, leave the image cell empty.</li>
  <li>Enter the original correct letter A–D in <code>answer</code>, even when the choices are figures. Give a written prompt when possible. A question diagram may serve as the prompt if it contains all the instructions.</li>
  <li>Select the CSV and the <code>images</code> folder together and compress them as a ZIP. Open the ZIP to verify that <code>questions.csv</code> is at the top level.</li>
 </ol>
 <pre>paper.zip
├── questions.csv
└── images/
    ├── prompt.png
    └── choice-a.png</pre>
 <p>This row uses a prompt image, an image-only option A, and three text options.</p>
 <pre>question,A,B,C,D,answer,question_image,option_a_image
Which option shows a figure with exactly four sides?,,A circle,A triangle,A pentagon,A,images/prompt.png,images/choice-a.png</pre>
 <p>Each paper can contain up to 500 questions. A CSV can be up to 1 MB. A ZIP can be up to 3 MB both compressed and unpacked, with up to 128 entries. Each image can be up to 500 KB, with up to 2 MB of images per paper and at most 8 megapixels and 8,192 pixels on either side per image.</p>
 <h3>Upload and check your paper</h3>
 <ol>
  <li>Choose the <code>.csv</code> or <code>.zip</code> file in the upload form and wait for the question count.</li>
  <li>Preview the questions and check each answer letter and figure. Set the number of questions, time, and marks, then save the paper.</li>
 </ol>
 <h3>Common mistakes</h3>
 <ul>
  <li>If an option is missing, add text or a valid image for the letter named in the error. If choices are identical, replace one with a different choice.</li>
  <li>If an image is missing, match its filename and letter case exactly. Check that it is directly inside <code>images/</code> and that the file opens before you compress it.</li>
  <li>If a CSV row has the wrong number of columns, check for a missing comma or a comma inside an unquoted cell. If a ZIP is rejected, remove extra files and outer folders. Use a single root CSV and only images referenced by the paper. Unencrypted ZIPs are supported.</li>
 </ul>
</details>`;
