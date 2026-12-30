import * as React from "react";

/** The shared icons have no camera yet. The lens is a hole, so it works on any background. */
const CameraIcon: React.FunctionComponent = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M9 4h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3Zm3 4.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9Zm0 2.200a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600Z"
    />
  </svg>
);

export default CameraIcon;
