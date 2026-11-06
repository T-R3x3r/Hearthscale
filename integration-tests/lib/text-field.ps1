# A window with one field that gives its text to UI Automation, for a test of the
# text around the cursor. It writes its handle once the field has the focus.
param(
  [string]$Text = '',
  [int]$Start = 0,
  [int]$Length = 0,
  [switch]$Password
)
Add-Type -AssemblyName PresentationFramework
$window = New-Object System.Windows.Window
$window.Width = 400
$window.Height = 200
if ($Password) {
  $field = New-Object System.Windows.Controls.PasswordBox
  $field.Password = $Text
} else {
  $field = New-Object System.Windows.Controls.TextBox
  $field.Text = $Text
}
$window.Content = $field
$window.Add_ContentRendered({
  [void]$field.Focus()
  if (-not $Password) { $field.Select($Start, $Length) }
  $handle = (New-Object System.Windows.Interop.WindowInteropHelper($window)).Handle.ToInt64()
  [Console]::Out.WriteLine($handle)
  [Console]::Out.Flush()
})
[void]$window.ShowDialog()
