package com.aim4price.tracker;

import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33)
public class PairingKeyboardTest {
 private EditText findCodeField(View view) {
  if (view instanceof EditText) return (EditText) view;
  if (view instanceof ViewGroup) {
   ViewGroup group = (ViewGroup) view;
   for (int i = 0; i < group.getChildCount(); i++) {
    EditText code = findCodeField(group.getChildAt(i));
    if (code != null) return code;
   }
  }
  return null;
 }

 @Test public void keyboardGoRunsConnectPhoneValidation() {
  MainActivity activity = Robolectric.buildActivity(MainActivity.class).setup().get();
  EditText code = findCodeField(activity.findViewById(android.R.id.content));
  assertNotNull(code);
  assertEquals(EditorInfo.IME_ACTION_GO, code.getImeOptions() & EditorInfo.IME_MASK_ACTION);
  code.setText("incomplete");
  code.onEditorAction(EditorInfo.IME_ACTION_GO);
  assertEquals("Enter the full pairing code shown on atASSET.", activity.status.getText().toString());
 }
}
